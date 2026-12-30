import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildSponsors } from "../src/build.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const VALID = {
	id: "acme",
	name: "Acme",
	startsAt: "2027-01-05T00:00:00+08:00",
	endsAt: "2027-02-05T00:00:00+08:00",
	tagline: { zh: "一句话", en: "One line" },
	placements: { welcome: { url: "https://acme.test/?from=welcome" } },
};

async function build(t, source, { files = {}, options } = {}) {
	const root = await mkdtemp(join(tmpdir(), "sponsors-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	await mkdir(join(root, "builder"));
	await mkdir(join(root, "acme"));
	const all = { "sponsor.json": JSON.stringify(source), "icon.svg": SVG, "logo-light.svg": SVG, "logo-dark.svg": SVG, ...files };
	for (const [name, content] of Object.entries(all)) {
		if (content !== null) await writeFile(join(root, "acme", name), content);
	}
	return buildSponsors(root, options);
}

test("inlines the logos and keeps the campaign window", async (t) => {
	const index = await build(t, VALID);
	assert.equal(index.schemaVersion, 1);
	assert.equal(index.sponsors[0].logo.light, `data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}`);
	assert.equal(index.sponsors[0].endsAt, VALID.endsAt);
});

test("leaves drafts out unless asked", async (t) => {
	const draft = { ...VALID, draft: true };
	assert.deepEqual((await build(t, draft)).sponsors, []);
	const preview = await build(t, draft, { options: { includeDrafts: true } });
	assert.equal(preview.sponsors[0].id, "acme");
	assert.equal("draft" in preview.sponsors[0], false);
});

test("a provider needs a supported protocol and https", async (t) => {
	const provider = {
		id: "acme",
		name: "Acme",
		api: "openai-completions",
		baseUrl: "https://api.acme.test/v1",
		url: "https://acme.test",
	};
	assert.equal((await build(t, { ...VALID, provider })).sponsors[0].provider.id, "acme");
	await assert.rejects(build(t, { ...VALID, provider: { ...provider, api: "soap" } }), /provider\.api/);
	await assert.rejects(
		build(t, { ...VALID, provider: { ...provider, baseUrl: "http://api.acme.test" } }),
		/provider\.baseUrl/,
	);
});

for (const [name, change, expected] of [
	["a date without an offset", { startsAt: "2027-01-05T00:00:00" }, /startsAt/],
	["an end before the start", { endsAt: "2026-01-05T00:00:00+08:00" }, /endsAt/],
	["a placement Vetta does not have", { placements: { popup: { url: "https://acme.test" } } }, /popup/],
	["a missing translation", { tagline: { zh: "一句话" } }, /tagline\.en/],
	["a misspelled field", { endAt: "2027-02-05" }, /endAt/],
]) {
	test(`refuses ${name}`, async (t) => {
		await assert.rejects(build(t, { ...VALID, ...change }), expected);
	});
}

test("refuses a missing or oversized icon", async (t) => {
	await assert.rejects(build(t, VALID, { files: { "icon.svg": null } }), /icon\.svg/);
	await assert.rejects(build(t, VALID, { files: { "icon.svg": "x".repeat(8193) } }), /8 KB/);
});

test("refuses a missing dark logo", async (t) => {
	await assert.rejects(build(t, VALID, { files: { "logo-dark.svg": null } }), /logo-dark/);
});

test("puts explicit order first, then the earliest start", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "sponsors-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const sources = [
		{ id: "a-late", startsAt: "2027-01-20T00:00:00+08:00" },
		{ id: "b-early", startsAt: "2027-01-05T00:00:00+08:00" },
		{ id: "c-second", order: 2 },
		{ id: "d-first", order: 1 },
	];
	for (const source of sources) {
		await mkdir(join(root, source.id));
		await writeFile(join(root, source.id, "sponsor.json"), JSON.stringify({ ...VALID, ...source }));
		for (const name of ["icon", "logo-light", "logo-dark"]) await writeFile(join(root, source.id, `${name}.svg`), SVG);
	}
	const { sponsors } = await buildSponsors(root);
	assert.deepEqual(sponsors.map((sponsor) => sponsor.id), ["d-first", "c-second", "b-early", "a-late"]);
	assert.equal("order" in sponsors[0], false);
	await assert.rejects(build(t, { ...VALID, order: "1" }), /order/);
});

test("a place can have its own text, in both languages", async (t) => {
	const place = (text) => ({ ...VALID, placements: { welcome: { url: "https://acme.test", text } } });
	const text = { zh: "提示里的话", en: "Notice text" };
	assert.deepEqual((await build(t, place(text))).sponsors[0].placements.welcome.text, text);
	await assert.rejects(build(t, place({ zh: "只有中文" })), /placements\.welcome\.text\.en/);
});
