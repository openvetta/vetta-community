import { createHash } from "node:crypto";
import { MAX_CATEGORIES_PER_PLUGIN, pluginCategories, trustLevel } from "./config.mjs";
import { TransientError } from "./github.mjs";
import { inspectPackage } from "./package.mjs";

export const EMPTY_STATE = { schemaVersion: 1, owners: {}, versions: {}, repositories: {}, presentations: {} };
export const MAX_PLUGINS_PER_REPOSITORY = 20;
/** Older packages of a repository with a long history are read over the next runs. */
export const MAX_NEW_PACKAGES_PER_RUN = 60;

/** First Vetta release that shows this index. */
const MIN_APP_VERSION = "0.6.79";
const REPOSITORY = "https://github.com/openvetta/vetta-community";

function compareVersions(left, right) {
	const a = left.split(".").map(Number);
	const b = right.split(".").map(Number);
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

const message = (error) => (error instanceof Error ? error.message : String(error)).slice(0, 500);

async function readAssets(repository, previous, download) {
	const known = previous?.assets ?? {};
	const assets = {};
	const presentations = {};
	const problems = [];
	let fresh = 0;
	for (const asset of repository.assets) {
		if (known[asset.key]) {
			assets[asset.key] = known[asset.key];
			continue;
		}
		if (fresh >= MAX_NEW_PACKAGES_PER_RUN) continue;
		fresh += 1;
		try {
			const { presentation, ...details } = inspectPackage(await download(asset));
			assets[asset.key] = { name: asset.name, url: asset.url, ...details };
			presentations[asset.key] = presentation;
		} catch (error) {
			if (error instanceof TransientError || error?.name === "TimeoutError" || error instanceof TypeError) {
				problems.push({ package: asset.name, reason: `could not be downloaded, will retry: ${message(error)}` });
			} else {
				assets[asset.key] = { name: asset.name, error: message(error) };
			}
		}
	}
	// Past the window a missing asset may simply be old. Within it, the author removed it.
	if (repository.windowFull) for (const [key, asset] of Object.entries(known)) assets[key] ??= asset;
	return { assets, presentations, problems };
}

function claim({ pluginId, repository, level, owners, config }) {
	const owner = owners[pluginId];
	if (owner !== undefined) return owner === repository.id ? undefined : "this plugin id already belongs to another repository";
	if (level !== "official") {
		if (config.reservedIds.has(pluginId) || config.reservedPrefixes.some((prefix) => pluginId.startsWith(prefix)))
			return "this plugin id is reserved for Vetta";
		if (Object.values(owners).filter((id) => id === repository.id).length >= MAX_PLUGINS_PER_REPOSITORY)
			return `one repository can list at most ${MAX_PLUGINS_PER_REPOSITORY} plugins`;
	}
	owners[pluginId] = repository.id;
	return undefined;
}

/** Links in a README point into its repository; outside of it only absolute ones work. */
export function absoluteLinks(markdown, repository) {
	const base = `https://github.com/${repository.repo}`;
	const resolve = (target, kind) => {
		if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) return target;
		return `${base}/${kind}/${encodeURIComponent(repository.branch)}/${target.replace(/^\.?\//, "")}`;
	};
	return markdown
		.replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+)([^)\n]*)\)/g, (_all, image, text, target, rest) => `${image}[${text}](${resolve(target, image ? "raw" : "blob")}${rest})`)
		.replace(/(<img\b[^>]*?\ssrc=")([^"]+)(")/gi, (_all, head, target, tail) => `${head}${resolve(target, "raw")}${tail}`);
}

function toAbility({ asset, presentation, repository, level, categories }) {
	const i18n = Object.fromEntries(Object.entries(presentation.i18n).filter(([language]) => language !== "en"));
	return {
		type: "plugin",
		slug: asset.id,
		name: presentation.name,
		description: presentation.description,
		version: asset.version,
		license: repository.license,
		// The account GitHub vouches for, not the name the package gives itself.
		author: repository.owner,
		...(level ? { trust: level } : {}),
		// Released versions of Vetta read the single category and ignore the list.
		...(categories.length > 0 ? { category: categories[0].id, categoryI18n: categories[0].i18n, categories } : {}),
		detail: {
			meta: [{ key: "repository", value: `https://github.com/${repository.repo}` }],
			...(Object.keys(i18n).length > 0 ? { i18n } : {}),
		},
		source: { path: `abilities/plugins/${asset.id}` },
		releases: [
			{
				version: asset.version,
				minAppVersion: MIN_APP_VERSION,
				pluginApiVersion: asset.pluginApiVersion,
				permissions: asset.permissions,
				commands: asset.commands,
				artifact: { url: asset.url, sha256: asset.sha256 },
			},
		],
	};
}

function toFiles(ability, presentation, repository) {
	const dir = ability.source.path;
	const files = new Map();
	const icon = presentation.icon?.base64 ? `icon${presentation.icon.extension}` : presentation.icon?.reference;
	if (presentation.icon?.base64) files.set(`${dir}/${icon}`, Buffer.from(presentation.icon.base64, "base64"));
	const readme = presentation.readme ?? repository.readme;
	if (readme) files.set(`${dir}/README.md`, Buffer.from(absoluteLinks(readme, repository)));
	const descriptor = {
		schemaVersion: 1,
		type: "plugin",
		slug: ability.slug,
		version: ability.version,
		...(icon ? { icon } : {}),
		...(readme ? { detail: { format: "markdown", path: "README.md" } } : {}),
	};
	files.set(`${dir}/ability.json`, Buffer.from(`${JSON.stringify(descriptor, null, 2)}\n`));
	return files;
}

function blockList(config, owners) {
	const list = config.blockedPlugins.map(({ id, versions, reason }) => ({
		slug: id,
		...(versions ? { versions } : {}),
		...(reason ? { reason } : {}),
	}));
	for (const [slug, repositoryId] of Object.entries(owners)) {
		const entry = config.blockedRepositories.get(repositoryId);
		if (entry) list.push({ slug, ...(entry.reason ? { reason: entry.reason } : {}) });
	}
	return list.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
}

/** The app also installs straight from a repository address, where the plugin id may never have been listed. */
function blockedRepositories(config) {
	return [...config.blockedRepositories.values()]
		.map(({ id, repo, reason }) => ({ id, repository: repo, ...(reason ? { reason } : {}) }))
		.sort((a, b) => a.id - b.id);
}

/**
 * One pass over every tagged repository. A plugin that cannot be listed is reported and left out;
 * it never affects its neighbours.
 */
export async function buildIndex({ repositories, previous = EMPTY_STATE, config, download }) {
	const owners = { ...previous.owners };
	const versions = structuredClone(previous.versions);
	const state = { schemaVersion: 1, owners, versions, repositories: {}, presentations: {} };
	const report = {};
	const abilities = [];
	const files = new Map();

	const rank = (repository) => (config.trust.get(repository.id)?.level === "official" ? 0 : 1);
	const ordered = [...repositories].sort(
		(a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
	);
	for (const repository of ordered) {
		const lines = { repo: repository.repo, listed: [], problems: [], notes: [] };
		report[repository.id] = lines;
		if (!repository.eligible) {
			lines.problems.push({ reason: "the repository must be public, not archived, not a fork, and carry the vetta-plugin topic" });
			// Only repositories that were listed once are asked about again.
			const listed = previous.repositories[repository.id];
			if (listed) state.repositories[repository.id] = { ...listed, repo: repository.repo };
			continue;
		}
		if (config.blockedRepositories.has(repository.id)) {
			lines.problems.push({ reason: "this repository is blocked" });
			state.repositories[repository.id] = { nodeId: repository.nodeId, repo: repository.repo };
			continue;
		}
		if (repository.assets.length === 0) lines.problems.push({ reason: "no published release has a .vettapkg file" });

		const read = await readAssets(repository, previous.repositories[repository.id], download);
		lines.problems.push(...read.problems);
		state.repositories[repository.id] = { nodeId: repository.nodeId, repo: repository.repo, assets: read.assets };

		const byPlugin = new Map();
		// GitHub lists the newest release first; the oldest package of a version is the one that counts.
		for (const [key, asset] of Object.entries(read.assets).reverse()) {
			if (asset.error) lines.problems.push({ package: asset.name, reason: asset.error });
			else byPlugin.set(asset.id, [...(byPlugin.get(asset.id) ?? []), { key, asset }]);
		}
		for (const [pluginId, candidates] of byPlugin) {
			const level = trustLevel(config, repository.id, pluginId);
			const refused = claim({ pluginId, repository, level, owners, config });
			if (refused) {
				lines.problems.push({ plugin: pluginId, reason: refused });
				continue;
			}
			const blocks = config.blockedPlugins.filter((entry) => entry.id === pluginId);
			const published = (versions[pluginId] ??= {});
			let selected;
			const altered = new Set();
			for (const candidate of candidates) {
				const { version, sha256 } = candidate.asset;
				published[version] ??= sha256;
				if (published[version] !== sha256) altered.add(version);
				else if (blocks.some((entry) => !entry.versions || entry.versions.includes(version))) continue;
				else if (!selected || compareVersions(version, selected.asset.version) > 0) selected = candidate;
			}
			for (const version of altered) {
				if (candidates.some(({ asset }) => asset.version === version && asset.sha256 === published[version])) continue;
				lines.problems.push({ plugin: pluginId, reason: `${version} was published before with different content; raise the version` });
			}
			if (!selected) {
				if (blocks.length > 0) lines.problems.push({ plugin: pluginId, reason: "this plugin is blocked" });
				continue;
			}
			let presentation = read.presentations[selected.key] ?? previous.presentations[selected.key];
			if (!presentation) {
				try {
					presentation = inspectPackage(await download(selected.asset)).presentation;
				} catch (error) {
					lines.problems.push({ plugin: pluginId, reason: `could not be read again, will retry: ${message(error)}` });
					continue;
				}
			}
			state.presentations[selected.key] = presentation;
			const { categories: ids, ignored } = pluginCategories(config, pluginId, selected.asset.categories);
			for (const { name, reason } of ignored) {
				const why = reason === "limit" ? `only the first ${MAX_CATEGORIES_PER_PLUGIN} categories count` : `use one of ${Object.keys(config.categories).join(", ")}`;
				lines.notes.push({ plugin: pluginId, reason: `category "${name}" was ignored; ${why}` });
			}
			const categories = ids.map((id) => ({ id, i18n: config.categories[id] }));
			const ability = toAbility({ asset: selected.asset, presentation, repository, level, categories });
			abilities.push(ability);
			for (const [path, content] of toFiles(ability, presentation, repository)) files.set(path, content);
			lines.listed.push({ plugin: pluginId, version: ability.version });
		}
	}
	// A repository GitHub no longer returns keeps its ids: handing them on would hand over its users too.
	abilities.sort((a, b) => a.slug.localeCompare(b.slug, "en"));
	return { abilities, blocked: blockList(config, owners), blockedRepositories: blockedRepositories(config), files, state, report };
}

/** The client only downloads an index whose version changed, and rejects changed content under an old one. */
export function createManifest({ abilities, blocked, blockedRepositories = [], files, previousVersion, now = new Date() }) {
	const content = {
		schemaVersion: 3,
		name: "vetta-community",
		displayName: "Vetta Community",
		repository: REPOSITORY,
		minAppVersion: MIN_APP_VERSION,
		abilities,
		blocked,
		...(blockedRepositories.length > 0 ? { blockedRepositories } : {}),
	};
	const hash = createHash("sha256").update(JSON.stringify(content));
	for (const [path, data] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(`\0${path}\0`).update(data);
	const digest = hash.digest("hex").slice(0, 12);
	if (previousVersion?.endsWith(`-${digest}`)) return { manifest: { ...content, marketplaceVersion: previousVersion }, changed: false };
	const stamp = now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", ".");
	return { manifest: { ...content, marketplaceVersion: `${stamp}-${digest}` }, changed: true };
}

/** An outage can look like every author leaving at once. */
export function assertPlausible(previousCount, count) {
	if (previousCount >= 10 && count < previousCount / 2)
		throw new Error(`the index would drop from ${previousCount} to ${count} plugins; run again with --allow-shrink if that is right`);
}
