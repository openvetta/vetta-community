# 开发并发布 Vetta 插件

[English](DEVELOPING.md) | 简体中文

写给插件作者和帮他们写代码的 agent。需要 Node.js 22、GitHub 账号，以及正在运行的 Vetta，不需要 Vetta 源码。

插件可以增加页面、侧边面板、输入框按钮、消息卡片、文件预览，以及给 agent 用的工具。只是想给 agent 一套做事方法，写技能就够了；只是连接外部服务，用 MCP。

## 1. 创建

```bash
npx @vetta-org/plugin-cli@latest init my-plugin --id my-plugin --name "My Plugin"
cd my-plugin
npm install
```

ID 发布后不能改，先想好。只能用小写字母、数字和连字符，`vetta-` 开头的是保留的。

## 2. 读手册

```bash
npx vetta-plugin-cli docs --check-latest
```

这条命令会打印手册在本机的位置。手册随 SDK 安装，和你编译用的版本一致。先读其中的 `README.md`，要加什么功能，再读对应的那一章。

**给 agent：先读对应章节再写代码，不要凭记忆写 SDK 接口。** 新工程里的 `AGENTS.md` 列出了该读什么、什么时候读。

## 3. 编写和试用

```bash
npm run install:vetta        # 构建并装进正在运行的 Vetta，由用户在 Vetta 里确认
npx vetta-plugin-cli watch   # 之后改完代码自动更新
```

发布前检查：

- 只申请用到的权限，`pluginApiVersion` 写实际需要的最低版本。
- 用 Vetta 自己的组件（`@vetta-org/ui`）和主题色，深色和浅色都看一遍。
- 界面文字放进 `locales/en.json` 和 `locales/zh.json`。
- 在 `plugin.json` 里选分类，最多 2 个，例如 `"categories": ["Design"]`。只能用 [categories.json](categories.json) 里的名称，其他的会被忽略；想加新分类请[提 issue](https://github.com/openvetta/vetta-community/issues/new)。
- 运行 `npm run check`、`npm run build`、`npm run pack` 和 `npm run validate`。

[常用提示词](https://github.com/openvetta/plugins/tree/main/saved-prompts)是一个完整的小例子：有页面、侧边面板和输入框按钮，也有测试。

## 4. 发布

**给 agent：这一步会公开代码，创建仓库和推送前先征得用户同意。**

工程里还没有发布 workflow 的话，加到仓库根目录：

```bash
mkdir -p .github/workflows
curl -fsSL https://raw.githubusercontent.com/openvetta/plugins/main/.github/workflows/vetta-plugin-release.yml \
  -o .github/workflows/vetta-plugin-release.yml
```

创建公开仓库，加上 `vetta-plugin` topic：

```bash
git init -b main && git add . && git commit -m "feat: first version"
gh repo create my-plugin --public --source . --push
gh repo edit --add-topic vetta-plugin
```

推一个和 `plugin.json` 里 `version` 一致的 tag，workflow 会构建插件包并附到 Release：

```bash
git tag v0.1.0
git push origin v0.1.0
```

想马上收录，等 Release 出来后[提一个 issue](https://github.com/openvetta/vetta-community/issues/new?template=plugin.yml)，机器人会回复收录了什么，或者没收录的原因。不提也会被定时收录，可能要等几小时。

之后它会出现在 Vetta 0.6.79 及以上版本的「社区」里。

## 更新

升高 `plugin.json` 里的 `version`，提交，再推新的 tag。用户会看到更新，由他们决定何时安装。

已发布的版本不能替换，内容变了就要升版本号。

## 一个仓库放多个插件

每个插件一个目录，整个仓库共用一份 workflow 和一个 topic。每个插件各自收录、各自更新。

| tag | 发布什么 |
| --- | --- |
| `my-plugin-v1.2.0` | 只发布 ID 为 `my-plugin` 的插件 |
| `v3` | 发布所有插件，各用自己的版本号 |

## 收录规则

- 仓库是公开的，不是 fork，也没有归档。
- ID 归第一个用它被收录的仓库所有，每个仓库最多 20 个。
- 只收录正式 Release 里 `1.2.0` 这样的版本，不收预发布版；取最高的一个。
- 插件包不超过 50 MB。

## 信任

**收录不等于审核。** 插件在 Vetta 里运行，没有沙箱，所以新插件会标「未审核」，用户启用前也会看到提示。Vetta 团队可能给认识的作者标上「认可」，它不带来额外权限。

有恶意行为、冒充他人或侵权的插件会被移除，已安装的也会被停用。发现问题请[提 issue](https://github.com/openvetta/vetta-community/issues/new)。

想下架自己的插件，去掉 topic 或删除 Release 即可，已经安装的用户不受影响。
