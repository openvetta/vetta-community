# Vetta 社区

[English](README.md) | 简体中文

Vetta 社区制作和分享的内容。每个目录放一类，目前有 `plugins/`。

## 插件

任何人都可以发布 Vetta 插件，不用提 PR：

1. 放在自己的公开 GitHub 仓库里，加上 `vetta-plugin` topic。
2. 在 Release 附上 `.vettapkg`。`npx @vetta-org/plugin-cli init` 会生成一个 workflow，推版本 tag 时自动完成。

之后它就会出现在 Vetta 的「社区」里。一个仓库可以放多个插件，每个附一个包。索引定时更新，GitHub 可能延迟几小时；想马上收录就[提一个 issue](https://github.com/openvetta/vetta-community/issues/new?template=plugin.yml)，机器人会回复收录了什么、没收录的原因。

**收录不等于审核。** 插件在 Vetta 里运行，没有沙箱，请只安装你信任的作者的插件。

### `plugins/` 里有什么

| 文件 | 用途 |
| --- | --- |
| `trusted.json` | 标为「官方」或「认可」的仓库 |
| `blocked.json` | 从索引移除、并为已安装用户停用的插件与仓库 |
| `reserved.json` | 只有官方仓库能用的 ID |
| `indexer/` | 生成索引的脚本，只读取插件包，不运行 |

这里不放插件源码。索引生成在 `plugins-index` 分支，之前收录的记录在 `plugins-state` 分支。两个分支都不要手改：`plugins-state` 记着每个插件 ID 归哪个仓库。

### 打标记与封禁

仓库按数字 ID 识别，因为改名后旧名字可能被别人注册：

```bash
gh api repos/OWNER/REPO --jq .id
```

```jsonc
// trusted.json：level 是 official 或 verified；省略 plugins 表示整个仓库
{ "id": 123456, "repo": "alice/vetta-tools", "level": "verified", "plugins": ["foo"] }

// 官方插件进入 Vetta 的正常分类，不写就归到「其他」。可用的名称见 indexer/src/config.mjs
{ "id": 234567, "repo": "openvetta/plugins", "level": "official", "categories": { "bar": "Productivity" } }

// blocked.json 的 plugins：省略 versions 表示所有版本
{ "id": "foo", "versions": ["1.2.0"], "reason": { "en": "Sends files to a third party", "zh": "会把文件发给第三方" } }

// blocked.json 的 repositories
{ "id": 123456, "repo": "mallory/plugins", "reason": { "en": "Malware", "zh": "恶意软件" } }
```

合并到 `main` 并重新生成索引后生效。标记只影响显示，不带来任何权限。

### 开发索引器

```bash
cd plugins/indexer
npm ci --ignore-scripts
npm test
GITHUB_TOKEN=$(gh auth token) node src/main.mjs --index ../../.out/index --state ../../.out/state
```
