# Maintaining the plugin index

English | [简体中文](README.zh-CN.md)

For maintainers. To publish a plugin, read [DEVELOPING.md](../DEVELOPING.md).

## What is in `plugins/`

| File | Purpose |
| --- | --- |
| `trusted.json` | Repositories marked official or verified |
| `categories.json` | The categories there are, and the ones we set for a plugin ourselves |
| `blocked.json` | Plugins and repositories removed from the index and turned off for people who installed them |
| `reserved.json` | Ids only official repositories may use |
| `indexer/` | The script that builds the index. It reads packages and never runs them |

No plugin source is kept here. The index is generated on the `plugins-index` branch, and what earlier runs learned on `plugins-state`. Do not edit either by hand: `plugins-state` records which repository owns each plugin id.

## Marking and blocking

Repositories are identified by number, because a name can be taken over after a rename:

```bash
gh api repos/OWNER/REPO --jq .id
```

```jsonc
// trusted.json: "level" is "official" or "verified"; leave out "plugins" to mark all of them
{ "id": 123456, "repo": "alice/vetta-tools", "level": "verified", "plugins": ["foo"] }

// blocked.json, "plugins": leave out "versions" to block every version
{ "id": "foo", "versions": ["1.2.0"], "reason": { "en": "Sends files to a third party", "zh": "会把文件发给第三方" } }

// blocked.json, "repositories"
{ "id": 123456, "repo": "mallory/plugins", "reason": { "en": "Malware", "zh": "恶意软件" } }
```

A change takes effect once it is merged into `main` and the index has been rebuilt. A mark only changes how a plugin is shown; it grants no permissions.

## Categories

Authors pick up to 2 from `categories.json` with `categories` in their `plugin.json`. Any other name is ignored and the plugin is still listed.

- To add a category, add it to `categories` with a Chinese and an English name. The key is its identity: do not change it later.
- If an author picked the wrong one, set it by plugin id in `overrides`. That replaces the author's choice; `[]` means no category.

## Working on the indexer

```bash
cd plugins/indexer
npm ci --ignore-scripts
npm test
GITHUB_TOKEN=$(gh auth token) node src/main.mjs --index ../../.out/index --state ../../.out/state
```
