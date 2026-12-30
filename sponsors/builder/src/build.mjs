import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const SCHEMA_VERSION = 1;
/** Every place that can show a sponsor. Vetta ignores places it does not know. */
export const PLACEMENTS = ["provider-card", "update", "welcome", "homepage"];
/** Protocols Vetta can talk to for a provider added from here. */
export const PROVIDER_APIS = ["openai-completions", "openai-responses", "anthropic-messages"];

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_LOGO_BYTES = 64 * 1024;
// Also saved into the user's model settings when they enable the provider, so it stays small.
const MAX_ICON_BYTES = 8 * 1024;
const TOP_LEVEL = new Set([
	"id", "name", "draft", "order", "startsAt", "endsAt", "tagline", "placements", "provider",
]);

/**
 * Turns the sponsor folders into the one file Vetta and the website download.
 * Logos are inlined, so text and pictures can never be from different versions.
 */
export async function buildSponsors(root, { includeDrafts = false } = {}) {
	const entries = await readdir(root, { withFileTypes: true });
	const folders = entries
		.filter((entry) => entry.isDirectory() && entry.name !== "builder")
		.map((entry) => entry.name)
		.sort();
	const sponsors = [];
	const errors = [];
	for (const folder of folders) {
		try {
			const sponsor = await readSponsor(root, folder, includeDrafts);
			if (sponsor) sponsors.push(sponsor);
		} catch (error) {
			errors.push(`${folder}: ${error.message}`);
		}
	}
	if (errors.length > 0) throw new Error(errors.join("\n"));
	// The order sponsors are shown in: explicit order first, then whoever started first.
	sponsors.sort((a, b) => a.order - b.order || a.startsAt - b.startsAt);
	return { schemaVersion: SCHEMA_VERSION, sponsors: sponsors.map(({ sponsor }) => sponsor) };
}

async function readSponsor(root, folder, includeDrafts) {
	const dir = join(root, folder);
	const source = JSON.parse(await readFile(join(dir, "sponsor.json"), "utf8"));
	for (const key of Object.keys(source)) check(TOP_LEVEL.has(key), `unknown field "${key}"`);
	check(source.id === folder && ID.test(folder), "id must match the folder name, in lowercase kebab-case");
	check(source.draft === undefined || typeof source.draft === "boolean", "draft must be true or false");
	check(source.order === undefined || Number.isInteger(source.order), "order must be a whole number");
	const startsAt = date(source.startsAt, "startsAt");
	const endsAt = date(source.endsAt, "endsAt");
	check(startsAt < endsAt, "endsAt must be after startsAt");

	const placements = source.placements ?? {};
	for (const [key, value] of Object.entries(placements)) {
		check(PLACEMENTS.includes(key), `unknown placement "${key}"`);
		https(value?.url, `placements.${key}.url`);
		if (value.text !== undefined) localized(value.text, `placements.${key}.text`);
		for (const field of Object.keys(value)) {
			check(field === "url" || field === "text", `unknown field "placements.${key}.${field}"`);
		}
	}
	const sponsor = {
		id: source.id,
		name: text(source.name, "name"),
		startsAt: source.startsAt,
		endsAt: source.endsAt,
		tagline: localized(source.tagline, "tagline"),
		icon: await image(dir, "icon", MAX_ICON_BYTES),
		logo: {
			light: await image(dir, "logo-light", MAX_LOGO_BYTES),
			dark: await image(dir, "logo-dark", MAX_LOGO_BYTES),
		},
		placements,
		...(source.provider ? { provider: provider(source.provider) } : {}),
	};
	if (source.draft && !includeDrafts) return null;
	return { sponsor, order: source.order ?? Number.MAX_SAFE_INTEGER, startsAt };
}

function provider(source) {
	check(ID.test(source.id ?? ""), "provider.id must be lowercase kebab-case");
	check(PROVIDER_APIS.includes(source.api), `provider.api must be one of ${PROVIDER_APIS.join(", ")}`);
	https(source.baseUrl, "provider.baseUrl");
	https(source.url, "provider.url");
	return {
		id: source.id,
		name: text(source.name, "provider.name"),
		api: source.api,
		baseUrl: source.baseUrl,
		url: source.url,
	};
}

async function image(dir, name, maxBytes) {
	for (const [extension, type] of [["svg", "image/svg+xml"], ["png", "image/png"]]) {
		const content = await readFile(join(dir, `${name}.${extension}`)).catch(() => null);
		if (!content) continue;
		check(content.length <= maxBytes, `${name}.${extension} is larger than ${maxBytes / 1024} KB`);
		return `data:${type};base64,${content.toString("base64")}`;
	}
	throw new Error(`${name}.svg or ${name}.png is missing`);
}

function check(condition, message) {
	if (!condition) throw new Error(message);
}

function text(value, field) {
	check(typeof value === "string" && value.trim() !== "", `${field} is required`);
	return value;
}

function localized(value, field) {
	return { zh: text(value?.zh, `${field}.zh`), en: text(value?.en, `${field}.en`) };
}

function https(value, field) {
	check(typeof value === "string" && URL.canParse(value), `${field} must be a URL`);
	const url = new URL(value);
	check(url.protocol === "https:" && !url.username && !url.password, `${field} must be an https URL`);
}

/** The offset is required: without one, the campaign would start at a different moment on every computer. */
function date(value, field) {
	const valid = typeof value === "string" && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && !Number.isNaN(Date.parse(value));
	check(valid, `${field} must be a date and time with a UTC offset`);
	return Date.parse(value);
}
