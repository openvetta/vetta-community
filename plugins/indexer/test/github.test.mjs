import assert from "node:assert/strict";
import { test } from "node:test";
import { createGitHub } from "../src/github.mjs";
import { findRepository, renderReply } from "../src/reply.mjs";

const answer = (body) => new Response(JSON.stringify(body));
const page = (repositoryCount, ids) => answer({ data: { search: { repositoryCount, pageInfo: { hasNextPage: false }, nodes: ids.map((id) => ({ id })) } } });

test("a search over GitHub's cap is split by creation date", async () => {
	const queries = [];
	const github = createGitHub({
		token: "t",
		fetcher: async (_url, init) => {
			queries.push(JSON.parse(init.body).variables.q);
			return queries.length === 1 ? page(1_200, ["ignored"]) : page(600, [`half${queries.length}`]);
		},
	});
	assert.deepEqual(await github.search(new Date("2026-12-30T00:00:00Z")), ["half2", "half3"]);
	assert.equal(new Set(queries).size, 3);
});

test("a deleted repository is skipped, any other error stops the run", async () => {
	const make = (type) => createGitHub({ token: "t", sleep: async () => {}, fetcher: async () => answer({ data: { nodes: [null] }, errors: [{ type, message: "no" }] }) });
	assert.deepEqual(await make("NOT_FOUND").hydrate(["a"]), []);
	await assert.rejects(make("RATE_LIMITED").hydrate(["a"]), /no/);
});

test("the token is not sent with package downloads", async () => {
	const github = createGitHub({ token: "secret", fetcher: async (_url, init) => { assert.equal(init.headers, undefined); return new Response("data"); } });
	assert.equal((await github.download({ url: "https://github.com/a", size: 4 })).toString(), "data");
});

test("replies name what was listed and what was not", () => {
	assert.equal(findRepository("### Repository\n\nhttps://github.com/alice/tools.git"), "alice/tools");
	const report = { 1: { repo: "Alice/tools", listed: [{ plugin: "foo", version: "1.0.0" }], problems: [{ package: "b.vettapkg", reason: "bad @someone" }] } };
	const reply = renderReply("alice/tools", report);
	assert.match(reply, /`foo` 1\.0\.0/);
	assert.doesNotMatch(reply, /@someone/);
	const noted = renderReply("a/b", { 1: { repo: "a/b", listed: [{ plugin: "foo", version: "1.0.0" }], problems: [], notes: [{ plugin: "foo", reason: "category ignored" }] } });
	assert.match(noted, /Notes:\n\n- `foo`: category ignored/);
	assert.doesNotMatch(noted, /Not listed/);
	assert.match(renderReply("bob/none", report), /could not be read/);
});
