import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LEVELS = ["official", "verified"];

const isId = (value) => Number.isSafeInteger(value) && value > 0;

function readJson(dir, name) {
	return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

function fail(file, message) {
	throw new Error(`${file}: ${message}`);
}

/** A typo in these files decides who carries an official mark or who stays blocked, so nothing is skipped quietly. */
export function parseConfig({ trusted, blocked, reserved }) {
	const trust = new Map();
	for (const entry of trusted.repositories) {
		if (!isId(entry.id)) fail("trusted.json", `${entry.repo} needs the numeric repository id`);
		if (!LEVELS.includes(entry.level)) fail("trusted.json", `${entry.repo} has unknown level ${entry.level}`);
		if (entry.plugins !== undefined && !Array.isArray(entry.plugins)) fail("trusted.json", `${entry.repo} plugins must be a list`);
		if (trust.has(entry.id)) fail("trusted.json", `${entry.repo} is listed twice`);
		trust.set(entry.id, { level: entry.level, plugins: entry.plugins ? new Set(entry.plugins) : undefined });
	}
	for (const entry of blocked.plugins) {
		if (typeof entry.id !== "string" || !entry.id) fail("blocked.json", "a plugin entry has no id");
		if (entry.versions !== undefined && (!Array.isArray(entry.versions) || entry.versions.length === 0))
			fail("blocked.json", `${entry.id} versions must be a non-empty list`);
	}
	for (const entry of blocked.repositories) {
		if (!isId(entry.id)) fail("blocked.json", `${entry.repo} needs the numeric repository id`);
	}
	return {
		trust,
		blockedPlugins: blocked.plugins,
		blockedRepositories: new Map(blocked.repositories.map((entry) => [entry.id, entry])),
		reservedIds: new Set(reserved.ids),
		reservedPrefixes: reserved.prefixes,
	};
}

export function loadConfig(dir) {
	return parseConfig({
		trusted: readJson(dir, "trusted.json"),
		blocked: readJson(dir, "blocked.json"),
		reserved: readJson(dir, "reserved.json"),
	});
}

export function trustLevel(config, repositoryId, pluginId) {
	const entry = config.trust.get(repositoryId);
	if (!entry || (entry.plugins && !entry.plugins.has(pluginId))) return undefined;
	return entry.level;
}
