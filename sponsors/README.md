# Sponsors

[简体中文](README.zh-CN.md)

The sponsors shown in Vetta for desktop and on the website are configured here. Changes do not need a new Vetta release. Each sponsor has a folder:

```
sponsors/<id>/
  sponsor.json
  icon.svg         used in Vetta for desktop
  logo-light.svg   logo with the name, for the website on light backgrounds
  logo-dark.svg    logo with the name, for the website on dark backgrounds
```

Pictures can be SVG or PNG, up to 64 KB for logos and 8 KB for the icon. See [`modelgo/sponsor.json`](modelgo/sponsor.json) for the fields.

- `draft: true` keeps a sponsor unpublished. Remove it once the material and the dates are final.
- `startsAt` and `endsAt` need a UTC offset. A sponsor disappears by itself when it ends.
- `order` is optional, a whole number, lowest first. Sponsors without it follow, earliest start first. Every place except `welcome` uses this order.
- A sponsor is only shown in the `placements` it lists: `provider-card` is the sponsored providers section in model settings, `update` the update dialog, `welcome` a one-time notice on the new session page, `homepage` the website. `welcome` lists up to three sponsors together in random order and introduces the rest on the next launch.
- `tagline` is the default one-line description. To say something else in one place, such as a promotion, add a `text` there in both languages. `provider-card` wraps and is never cut off, so a long introduction fits there, with `\n` for line breaks. Keep the others to one short line. The website shows it next to the logo.

```json
"placements": {
  "welcome": {
    "url": "https://acme.com/?utm_adgroup=welcome",
    "text": { "zh": "新用户首月五折", "en": "Half price for the first month" }
  }
}
```

## Model provider

With a `provider`, people can enter a key and enable the sponsor right in that section. Without one it is only a line with a link:

```json
"provider": {
  "id": "acme",
  "name": "Acme",
  "api": "openai-completions",
  "baseUrl": "https://api.acme.com/v1",
  "url": "https://acme.com/?utm_adgroup=provider"
}
```

`api` is `openai-completions`, `openai-responses` or `anthropic-messages`. The provider must offer a `/models` endpoint.

**Users' API keys are sent to `baseUrl`. Check the domain before merging.** People who already enabled the provider keep the address they enabled it with; changing it here does not affect them.

Keep the folder after a sponsorship ends: the ads disappear, and people using the provider can still refresh models and change their key.

## Preview and publish

```sh
node sponsors/builder/src/main.mjs --drafts --out /tmp/sponsors.json
```

Start a development build of Vetta with `VETTA_SPONSORS_FILE=/tmp/sponsors.json` to see it, drafts included. The dates still apply.

Merging to `main` publishes to the `sponsors-index` branch. Vetta checks it at startup and every 6 hours.
