# 赞助商

[English](README.md)

Vetta 桌面端和官网展示的赞助商都在这里配置，改动不需要发新版本。每个赞助商一个目录：

```
sponsors/<id>/
  sponsor.json
  icon.svg         图标，桌面端用
  logo-light.svg   带文字的 Logo，官网浅色背景用
  logo-dark.svg    带文字的 Logo，官网深色背景用
```

图片可用 SVG 或 PNG，Logo 最大 64 KB，图标最大 8 KB。字段写法参考 [`modelgo/sponsor.json`](modelgo/sponsor.json)。

- `draft: true` 时不发布。材料齐全、日期确认后再去掉。
- `startsAt`、`endsAt` 必须带时区。到期自动撤下，不用再改配置。
- `order` 可省略，整数，小的排前面；不写的排在后面，按开始时间先后。除 `welcome` 外都按这个顺序。
- `placements` 里没写的位置不展示：`provider-card` 模型设置页的「赞助供应商」，`update` 更新弹窗，`welcome` 新会话页的一次性提示（多家时并列，随机排序，一次最多 3 家，其余下次启动再介绍），`homepage` 官网首页。
- `tagline` 是默认的一句话介绍。某个位置想用别的说法（例如写优惠），在该位置加 `text`，中英文都要写；`provider-card` 会完整换行显示，适合放长简介，可用 `\n` 换行；其他位置只有一行，请写短。官网首页展示 Logo 和这句话。

```json
"placements": {
  "welcome": {
    "url": "https://acme.com/?utm_adgroup=welcome",
    "text": { "zh": "新用户首月五折", "en": "Half price for the first month" }
  }
}
```

## 模型供应商

加上 `provider` 后，用户可以在「赞助供应商」里直接填 Key 启用；不加则只有一行介绍和链接：

```json
"provider": {
  "id": "acme",
  "name": "Acme",
  "api": "openai-completions",
  "baseUrl": "https://api.acme.com/v1",
  "url": "https://acme.com/?utm_adgroup=provider"
}
```

`api` 支持 `openai-completions`、`openai-responses`、`anthropic-messages`，服务商需要提供 `/models` 接口。

**用户的 API Key 会发往 `baseUrl`，合并前务必核对域名。** 已启用的用户继续使用启用时的地址，之后改这里不影响他们。

赞助结束后请保留目录：广告会消失，已启用该供应商的用户仍能更新模型和更换密钥。

## 预览与发布

```sh
node sponsors/builder/src/main.mjs --drafts --out /tmp/sponsors.json
```

用 `VETTA_SPONSORS_FILE=/tmp/sponsors.json` 启动 Vetta 开发版即可看到效果，包含草稿，但仍受起止日期限制。

合并到 `main` 后自动发布到 `sponsors-index` 分支。桌面端在启动时和之后每 6 小时检查一次。
