import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { assertPlausible, buildIndex, createManifest, EMPTY_STATE } from "./build.mjs";
import { loadConfig } from "./config.mjs";
import { createGitHub } from "./github.mjs";
import { findRepository } from "./reply.mjs";

const { values } = parseArgs({
	options: { index: { type: "string" }, state: { type: "string" }, issues: { type: "string" }, "allow-shrink": { type: "boolean" } },
});
if (!values.index || !values.state) throw new Error("usage: main.mjs --index <dir> --state <dir> [--issues <file>] [--allow-shrink]");
const indexDir = resolve(values.index);
const stateDir = resolve(values.state);
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required");

const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback);
const write = (path, data) => {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, data);
};

const config = loadConfig(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
const github = createGitHub({ token });
const previous = readJson(join(stateDir, "state.json"), EMPTY_STATE);
const manifestPath = join(indexDir, ".vetta", "marketplace.json");
const previousManifest = readJson(manifestPath, undefined);

// Search results lag and occasionally miss a repository, so known ones are always asked for directly.
const known = Object.values(previous.repositories).map((repository) => repository.nodeId);
const requested = [];
for (const issue of values.issues ? readJson(resolve(values.issues), []) : []) {
	const repo = findRepository(issue.body);
	const nodeId = repo ? await github.resolve(repo) : undefined;
	if (nodeId) requested.push(nodeId);
}
const repositories = await github.hydrate([...new Set([...known, ...requested, ...(await github.search())])]);
const result = await buildIndex({ repositories, previous, config, download: github.download });
if (!values["allow-shrink"]) assertPlausible(previousManifest?.abilities.length ?? 0, result.abilities.length);

const { manifest, changed } = createManifest({ ...result, previousVersion: previousManifest?.marketplaceVersion });
if (changed) {
	rmSync(join(indexDir, "abilities"), { recursive: true, force: true });
	for (const [path, data] of result.files) write(join(indexDir, path), data);
	write(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
write(join(stateDir, "state.json"), `${JSON.stringify(result.state, null, "\t")}\n`);
write(join(stateDir, "report.json"), `${JSON.stringify(result.report, null, "\t")}\n`);
console.log(`${repositories.length} repositories, ${result.abilities.length} plugins, ${changed ? "changed" : "unchanged"}: ${manifest.marketplaceVersion}`);
