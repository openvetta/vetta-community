export const TOPIC = "vetta-plugin";
export const RELEASE_WINDOW = 50;

const ENDPOINT = "https://api.github.com/graphql";
// GitHub returns at most this many results for one search, whatever the total says.
const SEARCH_CAP = 1_000;
const HYDRATE_BATCH = 10;
const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

const SEARCH_QUERY = `query($q: String!, $after: String) {
	search(query: $q, type: REPOSITORY, first: 100, after: $after) {
		repositoryCount
		pageInfo { hasNextPage endCursor }
		nodes { ... on Repository { id } }
	}
}`;

const RESOLVE_QUERY = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { id } }`;

const HYDRATE_QUERY = `query($ids: [ID!]!) {
	nodes(ids: $ids) {
		... on Repository {
			id databaseId nameWithOwner createdAt isArchived isFork isPrivate
			owner { login }
			licenseInfo { spdxId }
			defaultBranchRef { name }
			repositoryTopics(first: 50) { nodes { topic { name } } }
			readme: object(expression: "HEAD:README.md") { ... on Blob { text isTruncated byteSize } }
			releases(first: ${RELEASE_WINDOW}, orderBy: { field: CREATED_AT, direction: DESC }) {
				nodes {
					isDraft isPrerelease
					releaseAssets(first: 50) { nodes { id name size updatedAt downloadUrl } }
				}
			}
		}
	}
}`;

export function createGitHub({ token, fetcher = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
	async function graphql(query, variables) {
		let last;
		for (let attempt = 0; attempt < 3; attempt += 1) {
			if (attempt > 0) await sleep(5_000 * attempt);
			try {
				const response = await fetcher(ENDPOINT, {
					method: "POST",
					headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "vetta-community" },
					body: JSON.stringify({ query, variables }),
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				});
				if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
				const body = await response.json();
				// A deleted repository is an answer; anything else would look like authors removing their plugins.
				const errors = (body.errors ?? []).filter((error) => error.type !== "NOT_FOUND");
				if (errors.length > 0 || !body.data) throw new Error(errors[0]?.message ?? "GitHub answered without data");
				return body.data;
			} catch (error) {
				last = error;
			}
		}
		throw last;
	}

	async function searchRange(from, to) {
		const q = `topic:${TOPIC} archived:false fork:false created:${from.toISOString()}..${to.toISOString()}`;
		const first = (await graphql(SEARCH_QUERY, { q, after: null })).search;
		if (first.repositoryCount >= SEARCH_CAP) {
			const middle = new Date(Math.floor((from.getTime() + to.getTime()) / 2_000) * 1_000);
			if (middle <= from || middle >= to) throw new Error("too many repositories were created in the same second");
			return [...(await searchRange(from, middle)), ...(await searchRange(new Date(middle.getTime() + 1_000), to))];
		}
		const ids = first.nodes.map((node) => node.id);
		let page = first.pageInfo;
		while (page.hasNextPage) {
			const next = (await graphql(SEARCH_QUERY, { q, after: page.endCursor })).search;
			ids.push(...next.nodes.map((node) => node.id));
			page = next.pageInfo;
		}
		return ids;
	}

	return {
		/** Node ids of every public repository carrying the topic. */
		async search(now = new Date()) {
			const from = new Date("2008-01-01T00:00:00Z");
			const to = new Date(Math.floor(now.getTime() / 1_000) * 1_000 + 86_400_000);
			return [...new Set(await searchRange(from, to))];
		},

		/** Node id of a repository someone asked for by name; a new topic takes minutes to reach the search. */
		async resolve(repo) {
			const [owner, name] = repo.split("/");
			const { repository } = await graphql(RESOLVE_QUERY, { owner, name });
			return repository?.id;
		},

		async hydrate(nodeIds) {
			const repositories = [];
			for (let start = 0; start < nodeIds.length; start += HYDRATE_BATCH) {
				const { nodes } = await graphql(HYDRATE_QUERY, { ids: nodeIds.slice(start, start + HYDRATE_BATCH) });
				for (const node of nodes) if (node?.databaseId) repositories.push(toRepository(node));
			}
			return repositories;
		},

		async download(asset) {
			if (asset.size > MAX_PACKAGE_BYTES) throw new Error("the package is larger than 50 MB");
			// Release assets are public; the token must not follow the redirect to the storage host.
			const response = await fetcher(asset.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
			if (!response.ok) throw new TransientError(`the download answered ${response.status}`);
			const chunks = [];
			let total = 0;
			for await (const chunk of response.body) {
				total += chunk.length;
				if (total > MAX_PACKAGE_BYTES) throw new Error("the package is larger than 50 MB");
				chunks.push(chunk);
			}
			return Buffer.concat(chunks, total);
		},
	};
}

/** Says nothing about the package itself, so the result must not be remembered. */
export class TransientError extends Error {}

function toRepository(node) {
	const releases = node.releases.nodes;
	return {
		id: node.databaseId,
		nodeId: node.id,
		repo: node.nameWithOwner,
		owner: node.owner.login,
		createdAt: node.createdAt,
		license: node.licenseInfo?.spdxId && node.licenseInfo.spdxId !== "NOASSERTION" ? node.licenseInfo.spdxId : "",
		branch: node.defaultBranchRef?.name ?? "main",
		readme: node.readme?.text && !node.readme.isTruncated && node.readme.byteSize <= 64 * 1024 ? node.readme.text : undefined,
		eligible:
			!node.isArchived &&
			!node.isFork &&
			!node.isPrivate &&
			node.repositoryTopics.nodes.some(({ topic }) => topic.name === TOPIC),
		/** Releases older than these exist but were not read. */
		windowFull: releases.length >= RELEASE_WINDOW,
		assets: releases
			.filter((release) => !release.isDraft && !release.isPrerelease)
			.flatMap((release) => release.releaseAssets.nodes)
			.filter((asset) => asset.name.toLowerCase().endsWith(".vettapkg"))
			.map((asset) => ({ key: `${asset.id}@${asset.updatedAt}`, name: asset.name, size: asset.size, url: asset.downloadUrl })),
	};
}
