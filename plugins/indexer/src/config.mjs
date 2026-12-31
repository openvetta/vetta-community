import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LEVELS = ["official", "verified"];

export const MAX_CATEGORIES_PER_PLUGIN = 2;

const isId = (value) => Number.isSafeInteger(value) && value > 0;

function readJson(dir, name) {
	return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

function fail(file, message) {
	throw new Error(`${file}: ${message}`);
}

/** A typo in these files decides who carries an official mark or who stays blocked, so nothing is skipped quietly. */
export function parseConfig({ trusted, blocked, reserved, categories }) {
	const names = new Set();
	for (const [id, labels] of Object.entries(categories.categories)) {
		if (!labels.zh || !labels.en) fail("categories.json", `${id} needs a zh and an en name`);
		if (names.has(id.toLowerCase())) fail("categories.json", `${id} is listed twice`);
		names.add(id.toLowerCase());
	}
	const categoryOverrides = new Map();
	for (const [plugin, ids] of Object.entries(categories.overrides)) {
		if (!Array.isArray(ids) || ids.length > MAX_CATEGORIES_PER_PLUGIN)
			fail("categories.json", `${plugin} needs a list of at most ${MAX_CATEGORIES_PER_PLUGIN} categories`);
		for (const id of ids) if (!Object.hasOwn(categories.categories, id)) fail("categories.json", `${plugin} has unknown category ${id}`);
		categoryOverrides.set(plugin, ids);
	}
	const trust = new Map();
	for (const entry of trusted.repositories) {
		if (!isId(entry.id)) fail("trusted.json", `${entry.repo} needs the numeric repository id`);
		if (!LEVELS.includes(entry.level)) fail("trusted.json", `${entry.repo} has unknown level ${entry.level}`);
		if (entry.plugins !== undefined && !Array.isArray(entry.plugins)) fail("trusted.json", `${entry.repo} plugins must be a list`);
		if (entry.categories) fail("trusted.json", `${entry.repo}: categories belong in categories.json`);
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
		categories: categories.categories,
		categoryOverrides,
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
		categories: readJson(dir, "categories.json"),
	});
}

export function trustLevel(config, repositoryId, pluginId) {
	const entry = config.trust.get(repositoryId);
	if (!entry || (entry.plugins && !entry.plugins.has(pluginId))) return undefined;
	return entry.level;
}

/**
 * The categories a plugin is listed under. `declared` is what its author wrote: a name we do not have
 * costs only that category. An override replaces the author's choice, and an empty one removes it.
 */
export function pluginCategories(config, pluginId, declared = []) {
	const override = config.categoryOverrides.get(pluginId);
	if (override) return { categories: override, ignored: [] };
	const byName = new Map(Object.keys(config.categories).map((id) => [id.toLowerCase(), id]));
	const known = new Set();
	const ignored = [];
	for (const name of declared) {
		const id = byName.get(name.toLowerCase());
		if (id && (known.has(id) || known.size < MAX_CATEGORIES_PER_PLUGIN)) known.add(id);
		else ignored.push({ name, reason: id ? "limit" : "unknown" });
	}
	return { categories: [...known], ignored };
}
