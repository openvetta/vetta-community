# 维护插件索引

[English](README.md) | 简体中文

给维护者看的。想发布插件请看 [DEVELOPING.zh-CN.md](../DEVELOPING.zh-CN.md)。

## `plugins/` 里有什么

| 文件 | 用途 |
| --- | --- |
| `trusted.json` | 标为「官方」或「认可」的仓库 |
| `categories.json` | 允许的分类，以及由我们指定的插件分类 |
| `blocked.json` | 从索引移除、并为已安装用户停用的插件与仓库 |
| `reserved.json` | 只有官方仓库能用的 ID |
| `indexer/` | 生成索引的脚本，只读取插件包，不运行 |

这里不放插件源码。索引生成在 `plugins-index` 分支，之前收录的记录在 `plugins-state` 分支。两个分支都不要手改：`plugins-state` 记着每个插件 ID 归哪个仓库。

## 打标记与封禁

仓库按数字 ID 识别，因为改名后旧名字可能被别人注册：

```bash
gh api repos/OWNER/REPO --jq .id
```

```jsonc
// trusted.json：level 是 official 或 verified；省略 plugins 表示整个仓库
{ "id": 123456, "repo": "alice/vetta-tools", "level": "verified", "plugins": ["foo"] }

// blocked.json 的 plugins：省略 versions 表示所有版本
{ "id": "foo", "versions": ["1.2.0"], "reason": { "en": "Sends files to a third party", "zh": "会把文件发给第三方" } }

// blocked.json 的 repositories
{ "id": 123456, "repo": "mallory/plugins", "reason": { "en": "Malware", "zh": "恶意软件" } }
```

合并到 `main` 并重新生成索引后生效。标记只影响显示，不带来任何权限。

## 分类

作者在 `plugin.json` 的 `categories` 里从 `categories.json` 选，最多 2 个。不在名单里的会被忽略，插件照常收录。

- 新增分类：在 `categories` 里加一项，写好中英文名。键名是分类的身份，加了就不要改。
- 作者选错了：在 `overrides` 里按插件 ID 指定，会取代作者的选择；写 `[]` 表示不分类。

## 开发索引器

```bash
cd plugins/indexer
npm ci --ignore-scripts
npm test
GITHUB_TOKEN=$(gh auth token) node src/main.mjs --index ../../.out/index --state ../../.out/state
```
