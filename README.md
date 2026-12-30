# Vetta Community

English | [简体中文](README.zh-CN.md)

What the Vetta community makes and shares. Each directory is one topic; for now there is `plugins/`.

## Plugins

Anyone can publish a plugin for Vetta without opening a pull request:

1. Keep it in a public GitHub repository of your own, and add the `vetta-plugin` topic.
2. Attach the `.vettapkg` to a release. `npx @vetta-org/plugin-cli init` sets up a workflow that does it when you push a version tag.

It then shows up under Community in Vetta. One repository can hold several plugins: attach a package for each. The index is rebuilt on a schedule, which GitHub may delay by hours. To be checked right away, [open an issue](https://github.com/openvetta/vetta-community/issues/new?template=plugin.yml); the bot replies with what it listed and why it left anything out.

**Listed does not mean reviewed.** Plugins run inside Vetta without a sandbox. Install only those whose author you trust.

### What is in `plugins/`

| File | Purpose |
| --- | --- |
| `trusted.json` | Repositories marked official or verified |
| `blocked.json` | Plugins and repositories removed from the index and turned off for people who installed them |
| `reserved.json` | Ids only official repositories may use |
| `indexer/` | The script that builds the index. It reads packages and never runs them |

No plugin source is kept here. The index is generated on the `plugins-index` branch, and what earlier runs learned on `plugins-state`. Do not edit either by hand: `plugins-state` records which repository owns each plugin id.

### Marking and blocking

Repositories are identified by number, because a name can be taken over after a rename:

```bash
gh api repos/OWNER/REPO --jq .id
```

```jsonc
// trusted.json: "level" is "official" or "verified"; leave out "plugins" to mark all of them
{ "id": 123456, "repo": "alice/vetta-tools", "level": "verified", "plugins": ["foo"] }

// Official plugins appear in Vetta's own categories; without one they go under Other.
// The names are in indexer/src/config.mjs
{ "id": 234567, "repo": "openvetta/plugins", "level": "official", "categories": { "bar": "Productivity" } }

// blocked.json, "plugins": leave out "versions" to block every version
{ "id": "foo", "versions": ["1.2.0"], "reason": { "en": "Sends files to a third party", "zh": "会把文件发给第三方" } }

// blocked.json, "repositories"
{ "id": 123456, "repo": "mallory/plugins", "reason": { "en": "Malware", "zh": "恶意软件" } }
```

A change takes effect once it is merged into `main` and the index has been rebuilt. A mark only changes how a plugin is shown; it grants no permissions.

### Working on the indexer

```bash
cd plugins/indexer
npm ci --ignore-scripts
npm test
GITHUB_TOKEN=$(gh auth token) node src/main.mjs --index ../../.out/index --state ../../.out/state
```
