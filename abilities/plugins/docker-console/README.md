# Vetta plugins

Plugins for [Vetta](https://github.com/openvetta/open-vetta) made by the Vetta team. Each one has its own folder and is released on its own. Find them on the Abilities page in Vetta.

Vetta 团队做的插件。每个插件一个目录，各自发布，在 Vetta 的能力页里就能找到。

| Plugin | 插件 | |
| --- | --- | --- |
| [Saved Prompts](https://github.com/openvetta/plugins/blob/main/saved-prompts) | 常用提示词 | Keep the prompts you use often, and drop them into the composer. 存下常说的话，随时放进输入框。 |
| [DBX](https://github.com/openvetta/plugins/blob/main/dbx-mcp) | DBX | Let the agent use the databases you set up in DBX. 让 Agent 使用你在 DBX 里配置的数据库。 |
| [Docker](https://github.com/openvetta/plugins/blob/main/docker-console) | Docker | See every container, find out why one broke, and let the agent run Docker within your limits. 看清每个容器，查出问题原因，在你划定的范围内让 Agent 操作 Docker。 |
| [Vercel](https://github.com/openvetta/plugins/blob/main/vercel-console) | Vercel | See what is live, find out why a deployment failed, and publish or roll back with your approval. 看清线上版本，查出部署为什么失败，发布和回滚由你批准。 |

## Make your own / 做一个自己的插件

You do not need a pull request here: plugins are published from your own repository. See [Make and publish a Vetta plugin](https://github.com/openvetta/vetta-community/blob/main/plugins/DEVELOPING.md).

不用给这里提 PR，插件从你自己的仓库发布，见[开发并发布 Vetta 插件](https://github.com/openvetta/vetta-community/blob/main/plugins/DEVELOPING.zh-CN.md)。

## Release / 发布

Change the version in the plugin's `plugin.json`, commit, then push a tag such as `saved-prompts-v0.1.0`.

改好插件 `plugin.json` 里的版本并提交，然后推送 `saved-prompts-v0.1.0` 这样的 tag。
