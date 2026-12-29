---
title: "A no-JSX .mdx page rendered its GFM table as raw pipes"
date: 2026-07-16
category: integration-issues
module: docs-site
problem_type: integration_gap
component: documentation
severity: medium
applies_when:
  - "authoring a content page in an Astro Starlight site"
  - "a page uses the .mdx extension"
tags: [astro, starlight, mdx, remark-gfm, markdown-pipeline, rendered-review]
---

# A no-JSX .mdx page rendered its GFM table as raw pipes

## Context

In July 2026 a content page (harness-support.mdx) was authored with the `.mdx` extension
though it used no JSX. It built green, passed CI, and passed internal-link checks — but its
GFM table rendered as raw pipe text (`| a | b |`) in production. Renaming it to `.md` fixed
the table (PR #20).

The cause was not confirmed. `@astrojs/mdx` *was* registered: Starlight adds it when the
site does not (`@astrojs/starlight` `index.ts`, `if (!allIntegrations.find(... '@astrojs/mdx'))
integrations.push(mdx(...))`), so grepping `astro.config.*` for `mdx` gives a false negative.
A likely lead is a version mismatch on the July pins: `@astrojs/mdx` 5.0.6 did not read
`config.markdown.processor`, so it never received the `remarkGfm` set there. That was not
reproduced at the old pins.

At current pins (`@astrojs/starlight` 0.41.11, `@astrojs/mdx` 7.0.8) the failure does not
reproduce: MDX defaults `extendMarkdownConfig` to `true` and inherits the plugins from
`markdown.processor`, and a GFM table in a scratch `.mdx` page builds to a real `<table>`
(see issue #303).

## Guidance

- Author `.md` by default. Reach for `.mdx` only when a page genuinely needs JSX/component
  embeds. MDX is stricter (`{`, `<` and HTML comments) and goes through a separate compile
  path, so it can diverge from the `.md` pipeline after an Astro, Starlight or MDX bump.
- Build success and internal-link checks operate on the compiled route graph, not on
  rendered markup — neither can see a GFM table degrading to raw pipes.
- Fix for a no-JSX `.mdx` page: rename to `.md` (PR #20). No content change required.

## Why This Matters

- The failure is invisible to every automated CI gate in this repo (build, link check). It
  only shows up on the rendered page.
- A `.mdx` page that drops markdown plugins doesn't error — it produces degraded but
  shippable-looking output.

## When to Apply

- Before adding a new content page: prefer `.md` unless the page needs JSX.
- After bumping `astro`, `@astrojs/starlight`, `@astrojs/mdx` or the markdown processor:
  check a rendered `.mdx` page (for example `ethics.mdx`), not just the build exit code.

## Examples

Confirm which `@astrojs/mdx` the site actually runs — it comes through Starlight, not
`astro.config.*`:

```bash
grep -n '"@astrojs/mdx"' bun.lock
```

Detection required opening the rendered page, not reading build output — build exit code was
0 and the link checker passed.

## Prevention

- Default to `.md`; treat `.mdx` as an explicit, justified choice.
- The mandatory pre-push rendered-review gate (build the site, inspect actual pages in a
  browser, screenshots as evidence) exists precisely because build exit codes and link
  checkers can't see render-level breakage like this.

## Related

- PR #20 (harness-support.mdx → harness-support.md)
- Issue #303 (premise correction: Starlight registers `@astrojs/mdx`)
