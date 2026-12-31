import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";
import { absoluteLinks, assertPlausible, buildIndex, createManifest } from "../src/build.mjs";
import { loadConfig, parseConfig } from "../src/config.mjs";
import { TransientError } from "../src/github.mjs";
import { inspectPackage } from "../src/package.mjs";

function pack(id, version, { manifest = {}, files = {} } = {}) {
	const zip = new AdmZip();
	const plugin = {
		id, version, name: "%name%", description: "%description%", pluginApiVersion: "^2.0.0", defaultLocale: "zh",
		entry: "dist/mf-manifest.json", moduleFederation: { remoteName: id.replaceAll("-", "_"), expose: "./plugin" },
		permissions: ["ui.slot.global"], icon: "icon.svg", ...manifest,
	};
	zip.addFile("plugin.json", Buffer.from(JSON.stringify(plugin)));
	zip.addFile("dist/mf-manifest.json", Buffer.from("{}"));
	zip.addFile("icon.svg", Buffer.from("<svg/>"));
	zip.addFile("locales/zh.json", Buffer.from(JSON.stringify({ name: `${id} 中文`, description: "说明" })));
	zip.addFile("locales/en.json", Buffer.from(JSON.stringify({ name: `${id} en`, description: "about" })));
	for (const [path, content] of Object.entries(files)) zip.addFile(path, Buffer.from(content));
	return zip.toBuffer();
}

const downloads = new Map();
let serial = 0;
function asset(buffer) {
	serial += 1;
	const url = `https://github.com/x/y/releases/download/t/${serial}.vettapkg`;
	downloads.set(url, buffer);
	return { key: `A${serial}@now`, name: `${serial}.vettapkg`, size: buffer.length, url };
}
const download = async ({ url }) => downloads.get(url);

function repository(id, assets, extra = {}) {
	return {
		id, nodeId: `R${id}`, repo: `owner${id}/plugins`, owner: `owner${id}`, createdAt: `2026-01-${String(id).padStart(2, "0")}T00:00:00Z`,
		license: "MIT", branch: "main", readme: "![shot](docs/a.png)", eligible: true, windowFull: false, assets, ...extra,
	};
}

const CATEGORIES = {
	categories: {
		Development: { zh: "开发", en: "Development" }, Design: { zh: "设计", en: "Design" }, Browser: { zh: "浏览器", en: "Browser" },
	},
	overrides: {},
};

function config(overrides = {}) {
	return parseConfig({
		trusted: { repositories: [] }, blocked: { plugins: [], repositories: [] },
		reserved: { ids: ["feishu"], prefixes: ["vetta-"] }, categories: CATEGORIES, ...overrides,
	});
}

const run = (repositories, extra = {}) => buildIndex({ repositories, config: config(), download, ...extra });
const listed = (result) => result.abilities.map((item) => `${item.slug}@${item.version}`);

test("one repository lists every plugin at its own highest version", async () => {
	const result = await run([repository(1, [asset(pack("foo", "1.2.0")), asset(pack("bar", "2.0.0")), asset(pack("foo", "1.10.0"))])]);
	assert.deepEqual(listed(result), ["bar@2.0.0", "foo@1.10.0"]);
	const [bar] = result.abilities;
	assert.equal(bar.name, "bar en");
	assert.equal(bar.author, "owner1");
	assert.deepEqual(bar.detail.i18n, { zh: { name: "bar 中文", description: "说明" } });
	assert.match(result.files.get("abilities/plugins/bar/README.md").toString(), /owner1\/plugins\/raw\/main\/docs\/a\.png/);
	assert.ok(result.files.has("abilities/plugins/bar/icon.svg"));
});

test("a broken package leaves its neighbours listed and says why", async () => {
	const result = await run([repository(1, [asset(Buffer.from("not a zip")), asset(pack("beta", "1.0.0-rc.1")), asset(pack("good", "1.0.0"))])]);
	assert.deepEqual(listed(result), ["good@1.0.0"]);
	assert.equal(result.report[1].problems.length, 2);
});

test("a repackaged unchanged version keeps the first package", async () => {
	const original = asset(pack("foo", "1.0.0"));
	const first = await run([repository(1, [original])]);
	const again = asset(pack("foo", "1.0.0", { files: { "note.txt": "rebuilt" } }));
	const second = await run([repository(1, [again, original])], { previous: first.state });
	assert.equal(second.abilities[0].releases[0].artifact.url, original.url);
	assert.deepEqual(second.report[1].problems, []);
	const swapped = await run([repository(1, [again])], { previous: second.state });
	assert.deepEqual(listed(swapped), []);
	assert.match(swapped.report[1].problems[0].reason, /raise the version/);
});

test("an id stays with its first repository, even after that one is gone", async () => {
	const first = await run([repository(1, [asset(pack("foo", "1.0.0"))]), repository(2, [asset(pack("foo", "9.0.0"))])]);
	assert.deepEqual(listed(first), ["foo@1.0.0"]);
	const second = await run([repository(2, [asset(pack("foo", "9.0.1"))])], { previous: first.state });
	assert.deepEqual(listed(second), []);
	assert.match(second.report[2].problems[0].reason, /belongs to another/);
});

test("only repositories trusted as official may use reserved ids", async () => {
	const repos = () => [repository(1, [asset(pack("vetta-notes", "1.0.0")), asset(pack("foo", "1.0.0"))])];
	assert.deepEqual(listed(await run(repos())), ["foo@1.0.0"]);
	const official = config({ trusted: { repositories: [{ id: 1, repo: "a/b", level: "official", plugins: ["vetta-notes"] }] } });
	const result = await run(repos(), { config: official });
	assert.deepEqual(result.abilities.map((item) => [item.slug, item.trust]), [["foo", undefined], ["vetta-notes", "official"]]);
});

test("authors choose from our categories, and anything else costs only that category", async () => {
	const categories = ["design", "Hacking", "Design", "Development", "Browser"];
	const result = await run([repository(1, [asset(pack("foo", "1.0.0", { manifest: { categories } })), asset(pack("bar", "1.0.0", { manifest: { categories: "Design" } }))])]);
	const [bar, foo] = result.abilities;
	assert.equal("categories" in bar, false);
	assert.deepEqual(foo.categories, [{ id: "Design", i18n: { zh: "设计", en: "Design" } }, { id: "Development", i18n: { zh: "开发", en: "Development" } }]);
	assert.equal(foo.category, "Design");
	assert.equal(foo.categoryI18n.zh, "设计");
	assert.deepEqual(result.report[1].problems, []);
	assert.deepEqual(result.report[1].notes.map((note) => /"(.+)"/.exec(note.reason)[1]), ["Hacking", "Browser"]);
});

test("a category added later reaches plugins that were already read", async () => {
	const repos = [repository(1, [asset(pack("foo", "1.0.0", { manifest: { categories: ["Music"] } }))])];
	const first = await run(repos);
	assert.equal(first.abilities[0].category, undefined);
	const music = config({ categories: { categories: { Music: { zh: "音乐", en: "Music" } }, overrides: {} } });
	const second = await run(repos, { config: music, previous: first.state, download: async () => assert.fail("downloaded again") });
	assert.equal(second.abilities[0].category, "Music");
});

test("our choice of categories replaces the author's", async () => {
	const repos = [repository(1, ["foo", "bar"].map((id) => asset(pack(id, "1.0.0", { manifest: { categories: ["Development"] } }))))];
	const overriding = (overrides) => config({ categories: { ...CATEGORIES, overrides } });
	const [bar, foo] = (await run(repos, { config: overriding({ foo: ["Design"], bar: [] }) })).abilities;
	assert.equal(foo.category, "Design");
	assert.equal(bar.category, undefined);
	assert.throws(() => overriding({ foo: ["Desing"] }), /unknown category/);
	assert.throws(() => overriding({ foo: "Design" }), /needs a list/);
});

test("the files in this repository are valid", () => {
	assert.ok(loadConfig(fileURLToPath(new URL("../..", import.meta.url))).trust.size > 0);
});

test("blocking a version falls back, blocking a repository removes and names its plugins", async () => {
	const repos = [repository(1, [asset(pack("foo", "1.1.0")), asset(pack("foo", "1.0.0"))])];
	const version = config({ blocked: { plugins: [{ id: "foo", versions: ["1.1.0"] }], repositories: [] } });
	const first = await run(repos, { config: version });
	assert.deepEqual(listed(first), ["foo@1.0.0"]);
	assert.deepEqual(first.blocked, [{ slug: "foo", versions: ["1.1.0"] }]);
	const all = config({ blocked: { plugins: [], repositories: [{ id: 1, repo: "a/b", reason: { en: "bad" } }] } });
	const second = await run(repos, { config: all, previous: first.state });
	assert.deepEqual(listed(second), []);
	assert.deepEqual(second.blocked, [{ slug: "foo", reason: { en: "bad" } }]);
	assert.deepEqual(createManifest(second).manifest.blockedRepositories, [{ id: 1, repository: "a/b", reason: { en: "bad" } }]);
	assert.equal("blockedRepositories" in createManifest(first).manifest, false);
});

test("one repository cannot take more than twenty ids", async () => {
	const result = await run([repository(1, Array.from({ length: 22 }, (_, index) => asset(pack(`p${index}`, "1.0.0"))))]);
	assert.equal(result.abilities.length, 20);
});

test("known packages are not downloaded again, failed downloads are", async () => {
	const repos = [repository(1, [asset(pack("foo", "1.0.0"))])];
	const failed = await run(repos, { download: async () => { throw new TransientError("503"); } });
	assert.deepEqual(listed(failed), []);
	const first = await run(repos, { previous: failed.state });
	const second = await run(repos, { previous: first.state, download: async () => assert.fail("downloaded again") });
	assert.deepEqual(listed(second), ["foo@1.0.0"]);
});

test("an old release outside the window stays listed", async () => {
	const first = await run([repository(1, [asset(pack("old", "1.0.0"))])]);
	const second = await run([repository(1, [asset(pack("new", "1.0.0"))], { windowFull: true })], { previous: first.state });
	assert.deepEqual(listed(second), ["new@1.0.0", "old@1.0.0"]);
	const removed = await run([repository(1, [asset(pack("new", "1.0.1"))])], { previous: second.state });
	assert.deepEqual(listed(removed), ["new@1.0.1"]);
});

test("losing the topic delists the plugin and keeps its id", async () => {
	const repo = repository(1, [asset(pack("foo", "1.0.0"))]);
	const first = await run([repo]);
	const second = await run([{ ...repo, eligible: false }], { previous: first.state });
	assert.deepEqual(listed(second), []);
	assert.equal(second.state.owners.foo, 1);
	assert.deepEqual(listed(await run([repo], { previous: second.state })), ["foo@1.0.0"]);
});

test("the version changes exactly when the content does", async () => {
	const result = await run([repository(1, [asset(pack("foo", "1.0.0"))])]);
	const first = createManifest({ ...result, now: new Date("2026-12-30T10:00:00Z") });
	assert.match(first.manifest.marketplaceVersion, /^20261230\.1000-[a-f0-9]{12}$/);
	assert.equal(createManifest({ ...result, previousVersion: first.manifest.marketplaceVersion }).changed, false);
	const files = new Map(result.files).set("abilities/plugins/foo/README.md", Buffer.from("new"));
	assert.equal(createManifest({ ...result, files, previousVersion: first.manifest.marketplaceVersion }).changed, true);
});

test("a lying zip header cannot inflate past the limit", () => {
	const bomb = new AdmZip(pack("foo", "1.0.0", { files: { "README.md": "a".repeat(5_000_000) } }));
	assert.equal(inspectPackage(bomb.toBuffer()).presentation.readme, undefined);
	const raw = bomb.toBuffer();
	const size = Buffer.alloc(4);
	size.writeUInt32LE(5_000_000);
	const small = Buffer.alloc(4);
	small.writeUInt32LE(10);
	for (let at = raw.indexOf(size); at >= 0; at = raw.indexOf(size, at + 1)) small.copy(raw, at);
	assert.equal(inspectPackage(raw).presentation.readme, undefined);
});

test("bad configuration stops the run", () => {
	assert.throws(() => config({ trusted: { repositories: [{ repo: "a/b", level: "official" }] } }), /numeric/);
	assert.throws(() => config({ trusted: { repositories: [{ id: 1, repo: "a/b", level: "offical" }] } }), /unknown level/);
});

test("absolute links and anchors are left alone", () => {
	const text = "[a](https://x.y) [b](#c) [d](./docs/e.md)";
	assert.equal(absoluteLinks(text, { repo: "o/r", branch: "main" }), "[a](https://x.y) [b](#c) [d](https://github.com/o/r/blob/main/docs/e.md)");
});

test("a sudden collapse is not published", () => {
	assert.throws(() => assertPlausible(20, 5));
	assert.doesNotThrow(() => assertPlausible(4, 0));
});
