import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const escape = (value) => String(value).replace(/[`\r\n]/g, " ").replace(/@/g, "@\u200b");

export function findRepository(text) {
	const match = /(?:https:\/\/github\.com\/)?([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100})/.exec(text ?? "");
	return match?.[1].replace(/\.git$/, "");
}

export function renderReply(repo, report) {
	if (!repo) return "没有找到仓库地址，请按 `owner/repo` 填写后重新提交。\n\nNo repository found. Please open a new issue with it written as `owner/repo`.";
	const entry = Object.values(report).find((item) => item.repo.toLowerCase() === repo.toLowerCase());
	if (!entry)
		return `读不到 \`${escape(repo)}\`，请确认地址没写错、仓库是公开的。\n\n\`${escape(repo)}\` could not be read. Check the address and that the repository is public.`;
	const lines = [];
	const addReasons = (items) => {
		for (const item of items) {
			const name = item.plugin ?? item.package;
			lines.push(`- ${name ? `\`${escape(name)}\`: ` : ""}${escape(item.reason)}`);
		}
	};
	if (entry.listed.length > 0) {
		lines.push("已收录 / Listed:", "", ...entry.listed.map((item) => `- \`${escape(item.plugin)}\` ${escape(item.version)}`), "");
	}
	if (entry.problems.length > 0) {
		lines.push("未收录 / Not listed:", "");
		addReasons(entry.problems);
		lines.push("");
	}
	if (entry.notes?.length > 0) {
		lines.push("提示 / Notes:", "");
		addReasons(entry.notes);
	}
	return lines.join("\n").trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const [issuesPath, reportPath, outputDir] = process.argv.slice(2);
	const report = JSON.parse(readFileSync(reportPath, "utf8"));
	for (const issue of JSON.parse(readFileSync(issuesPath, "utf8")))
		writeFileSync(join(outputDir, `${issue.number}.md`), renderReply(findRepository(issue.body), report));
}
