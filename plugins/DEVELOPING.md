# Make and publish a Vetta plugin

English | [简体中文](DEVELOPING.zh-CN.md)

For plugin authors and their coding agents. You need Node.js 22, a GitHub account, and Vetta running on your computer. You do not need Vetta's source code.

A plugin can add pages, side panels, composer buttons, message cards, file previews, and tools for the agent. If you only want to give the agent instructions, a skill is enough; to connect an outside service, use MCP.

## 1. Create

```bash
npx @vetta-org/plugin-cli@latest init my-plugin --id my-plugin --name "My Plugin"
cd my-plugin
npm install
```

Choose the id with care: it cannot change after publishing. Use lowercase letters, digits and dashes. Ids starting with `vetta-` are reserved.

## 2. Read the manual

```bash
npx vetta-plugin-cli docs --check-latest
```

This prints where the manual is on disk. It comes with the SDK, so it matches the version you build against. Start with its `README.md`, then read the chapter for each thing you add. The manual is in Chinese.

**Agents: read the chapter before you write the code. Do not write SDK calls from memory.** `AGENTS.md` in the new project lists what to read and when.

## 3. Build and try it

```bash
npm run install:vetta        # build and install into the running Vetta; the user approves it there
npx vetta-plugin-cli watch   # then reload on every change
```

Before publishing:

- Ask only for the permissions you use, and set `pluginApiVersion` to the lowest version you need.
- Use Vetta's own components (`@vetta-org/ui`) and theme colors, and look at it in light and dark mode.
- Put user-facing text in `locales/en.json` and `locales/zh.json`.
- Pick up to 2 categories in `plugin.json`, such as `"categories": ["Design"]`. Only the names in [categories.json](categories.json) count, others are ignored. To suggest a new one, [open an issue](https://github.com/openvetta/vetta-community/issues/new).
- Run `npm run check`, `npm run build`, `npm run pack` and `npm run validate`.

[Saved Prompts](https://github.com/openvetta/plugins/tree/main/saved-prompts) is a small, complete example: a page, a side panel and a composer button, with tests.

## 4. Publish

**Agents: this makes the code public. Ask the user before creating the repository or pushing.**

Add the release workflow if the project does not have it yet. It goes in the root of the repository:

```bash
mkdir -p .github/workflows
curl -fsSL https://raw.githubusercontent.com/openvetta/plugins/main/.github/workflows/vetta-plugin-release.yml \
  -o .github/workflows/vetta-plugin-release.yml
```

Create a public repository and give it the `vetta-plugin` topic:

```bash
git init -b main && git add . && git commit -m "feat: first version"
gh repo create my-plugin --public --source . --push
gh repo edit --add-topic vetta-plugin
```

Push a tag that matches `version` in `plugin.json`. The workflow builds the package and attaches it to a release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

To be listed right away, [open an issue](https://github.com/openvetta/vetta-community/issues/new?template=plugin.yml) once the release is there. A bot replies with what it listed, or why not. Without an issue it is found on a schedule, which can take hours.

The plugin then appears under Community in Vetta 0.6.79 or later.

## Update

Raise `version` in `plugin.json`, commit, and push the new tag. Users see the update and decide when to install it.

A published version cannot be replaced: changed content needs a new version.

## Several plugins in one repository

Give each plugin its own directory, and put one workflow and one topic on the repository. Each plugin is listed and updated on its own.

| Tag | Publishes |
| --- | --- |
| `my-plugin-v1.2.0` | Only the plugin with the id `my-plugin` |
| `v3` | Every plugin, each with its own version |

## Rules

- The repository is public, and is neither a fork nor archived.
- An id belongs to the first repository listed with it. A repository can have up to 20.
- Only full releases with versions like `1.2.0` count, not pre-releases. The highest version is listed.
- A package is at most 50 MB.

## Trust

**Listed does not mean reviewed.** Plugins run inside Vetta without a sandbox, so new ones are marked Unreviewed and users are told before turning them on. The Vetta team may mark authors it knows as Verified. That grants no extra permissions.

Plugins that are malicious, impersonate others or infringe rights are removed and turned off for everyone who installed them. To report one, [open an issue](https://github.com/openvetta/vetta-community/issues/new).

To take your plugin down, remove the topic or delete its releases. People who installed it keep it.
