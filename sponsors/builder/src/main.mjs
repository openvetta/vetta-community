import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildSponsors } from "./build.mjs";

const { values } = parseArgs({
	options: { out: { type: "string" }, drafts: { type: "boolean", default: false } },
});
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const index = await buildSponsors(root, { includeDrafts: values.drafts });
if (values.out) {
	const out = resolve(values.out);
	await mkdir(dirname(out), { recursive: true });
	await writeFile(out, `${JSON.stringify(index)}\n`);
}
console.log(`${index.sponsors.length} sponsor(s): ${index.sponsors.map((sponsor) => sponsor.id).join(", ") || "none"}`);
