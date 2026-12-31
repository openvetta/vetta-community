import { createHash } from "node:crypto";
import { extname, posix } from "node:path";
import { inflateRawSync } from "node:zlib";
import { parsePluginManifest } from "@vetta-org/plugin-sdk/manifest";
import AdmZip from "adm-zip";

// The same rules the desktop client applies to an index entry. One entry it cannot parse takes the
// whole index down for every user, so they are checked here first.
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const API_RANGE = /^\^\d+\.\d+\.\d+$/;

const MAX_ENTRIES = 5_000;
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_README_BYTES = 64 * 1024;
const MAX_ICON_BYTES = 128 * 1024;
const ICON_TYPES = new Set([".gif", ".jpeg", ".jpg", ".png", ".svg", ".webp"]);
const LOCALE_FILE = /^locales\/([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.json$/;

/** The size in a zip header is the author's claim; the limit has to hold while inflating. */
function readEntry(archive, name, limit) {
	const entry = archive.getEntry(name);
	if (!entry || entry.isDirectory || entry.header.size > limit) return undefined;
	const data = entry.getCompressedData();
	if (entry.header.method === 0) return data.length <= limit ? data : undefined;
	if (entry.header.method !== 8) return undefined;
	try {
		return inflateRawSync(data, { maxOutputLength: limit });
	} catch {
		return undefined;
	}
}

function readLocales(archive) {
	const locales = {};
	for (const { entryName } of archive.getEntries()) {
		const language = LOCALE_FILE.exec(entryName)?.[1];
		if (!language) continue;
		try {
			const parsed = JSON.parse(readEntry(archive, entryName, MAX_JSON_BYTES)?.toString("utf8") ?? "null");
			if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) locales[language] = parsed;
		} catch {
			// A broken catalog only costs that translation.
		}
	}
	return locales;
}

function translate(value, catalog) {
	if (typeof value !== "string") return undefined;
	const key = /^%([^%]+)%$/.exec(value)?.[1];
	if (!key) return value;
	return typeof catalog?.[key] === "string" ? catalog[key] : undefined;
}

const clip = (value, max) => value?.replace(/\s+/g, " ").trim().slice(0, max) || undefined;

function readTexts(manifest, locales) {
	const read = (catalog) => ({
		name: clip(translate(manifest.name, catalog), 80),
		description: clip(translate(manifest.description, catalog), 400),
	});
	const order = ["en", manifest.defaultLocale ?? "zh", ...Object.keys(locales)];
	const base = {};
	for (const language of order) {
		const text = read(locales[language]);
		base.name ??= text.name;
		base.description ??= text.description;
	}
	const i18n = {};
	for (const [language, catalog] of Object.entries(locales)) {
		const text = read(catalog);
		if (text.name || text.description) i18n[language] = JSON.parse(JSON.stringify(text));
	}
	return { name: base.name ?? manifest.id, description: base.description ?? "", i18n };
}

function readIcon(archive, icon) {
	if (!icon) return undefined;
	if (/^solar:[a-z0-9-]+$/.test(icon)) return { reference: icon };
	const extension = extname(icon).toLowerCase();
	if (/^[a-z][a-z0-9+.-]*:/i.test(icon) || !ICON_TYPES.has(extension)) return undefined;
	const data = readEntry(archive, posix.normalize(icon).replace(/^\.\//, ""), MAX_ICON_BYTES);
	return data ? { extension, base64: data.toString("base64") } : undefined;
}

/** The author's own words, which the SDK does not know about. They are checked against our list on every run. */
function readCategories(value) {
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === "string" && item.trim()).slice(0, 10).map((item) => clip(item, 40));
}

/** Reads what the index needs from a `.vettapkg`. Nothing in the package is ever run or written to disk. */
export function inspectPackage(buffer) {
	const archive = new AdmZip(buffer);
	if (archive.getEntries().length > MAX_ENTRIES) throw new Error("the package has too many files");
	const raw = readEntry(archive, "plugin.json", MAX_JSON_BYTES);
	if (!raw) throw new Error("the package has no plugin.json at its root");
	const source = JSON.parse(raw.toString("utf8"));
	const manifest = parsePluginManifest(source);
	const categories = readCategories(source.categories);
	if (!SLUG.test(manifest.id)) throw new Error(`plugin id "${manifest.id}" may only use lowercase letters, digits and dashes`);
	if (!STABLE_VERSION.test(manifest.version)) throw new Error(`version "${manifest.version}" is not a stable x.y.z version`);
	if (!API_RANGE.test(manifest.pluginApiVersion ?? ""))
		throw new Error(`pluginApiVersion "${manifest.pluginApiVersion}" must look like ^2.0.0`);
	return {
		id: manifest.id,
		version: manifest.version,
		sha256: createHash("sha256").update(buffer).digest("hex"),
		pluginApiVersion: manifest.pluginApiVersion,
		permissions: [...(manifest.permissions ?? [])],
		commands: [...(manifest.commands ?? [])],
		...(categories.length > 0 ? { categories } : {}),
		presentation: {
			...readTexts(manifest, readLocales(archive)),
			icon: readIcon(archive, manifest.icon),
			readme: readEntry(archive, "README.md", MAX_README_BYTES)?.toString("utf8"),
		},
	};
}
