---
name: app-copy
description: Reintersect's user-visible copy conventions. Use when adding, changing, reviewing, or auditing any string a person can see in apps/dashboard, packages/tiptap-svelte, or packages/ui, including aria labels, placeholders, toasts, page titles, plurals, and the ICU message catalog in packages/copy.
---

# App Copy

All user-visible copy lives in `packages/copy/messages/en/*.json` and reaches components as
typed `m.<key>()` calls from `@reintersect/copy/messages`. Components never carry English
literals. `pnpm lint:copy` enforces this in CI and fails on any unsuppressed literal.

## Where a string goes

- One file per app area or per category of common phrase; the key prefix equals the file stem
  with `-` as `_` (`settings_workspace_*` in `settings-workspace.json`, `common_actions_*` in
  `common-actions.json`). `packages/copy/messages/README.md` lists every file.
- Reuse a `common_*` key only when the meaning is identical. A new file must also be listed in
  `packages/copy/project.inlang/settings.json` under `pathPattern`.
- Keys are `snake_case`, semantic, never the English text: `circles_delete_post_confirm_title`.

## Writing the message

- ICU MessageFormat. Variables are named: `"Continue with {noun}"`.
- Plurals: `"{count, plural, one {{count} member} other {{count} members}}"`. Always interpolate
  `{count}`; `#` is unsupported. Never use exact matches (`=0 {…}`); they compare as strings and
  never fire. Branch in code with a second key when zero needs different copy.
- `select` only over a closed literal union that already exists in the code.
- Keep the visible characters exact: `…`, a real non-breaking space, `&` not `&amp;`. No HTML.
- A plain apostrophe is literal. Double it only directly before a brace (`It''s {name}`).
- Agent-noun forms (`agentNoun.lower`, `.title`, `.lowerPlural`, `.titlePlural`, `.indefinite`)
  are chosen at the call site and passed as inputs; messages never inflect them.
- A sentence split by markup (a link in the middle) uses `_prefix`, `_link`, `_suffix` keys
  composed in Svelte. Prefer a complete sentence whenever the markup allows it.
- Page titles set through `titleStore.title` are copy too, one key per page.

## Using it

```svelte
<script lang="ts">
  import { m } from "@reintersect/copy/messages";
</script>

<h1>{m.circles_new_post_title()}</h1>
<button aria-label={m.common_a11y_close_dialog()}>…</button>
```

```ts
toast.error(m.common_feedback_couldnt_share_link());
const label = m.common_counts_members({ count });
```

Module-scope calls in config objects are fine while `en` is the only locale.

Text hugging an inline element (`Workspace settings<span class="sr-only"> (opens in a new tab)</span>`)
must stay hugged: a line break between `{m.x()}` and the element renders a visible space. When the
line exceeds 100 columns Biome splits it, so put
`<!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->`
directly after the parent's opening `>`; Biome then breaks inside the tag instead.

## What is not copy

User and agent content, Markdown, URLs and routes, analytics event names, test ids, CSS,
schema literals, error tags, `new Error` text, logs, product and provider names used as data,
emoji names, code-block language names, moment format tokens. Suppress a genuine technical
literal with a reason: `<!-- i18n-ignore: product name -->` before a markup node,
`// i18n-ignore: reason` on or above a script line, `// i18n-ignore-file: reason` in the first five
lines for a data table.

## Commands

- `pnpm codegen` regenerates `packages/copy/src/paraglide` (every Vite consumer also does this on
  start through `copyVitePlugin()`).
- `pnpm lint:copy` runs the audit; `pnpm --filter @reintersect/copy run copy:audit --frequency` lists
  repeated literals; `--json <path>` writes the machine-readable report; `--root <path>` narrows
  the scan while iterating.
- `pnpm --filter @reintersect/copy test` covers compile behaviour and the audit walkers.

## Voice pass

Every new or changed message goes through the `better-writing` skill and then the `humanizer`
skill before it lands in the catalog, so the copy reads like a person wrote it and matches the
product voice. Run them on the English values, not the keys, and keep the visible-character rules
above (real `…`, non-breaking spaces, no HTML) intact after the pass.

## Review checklist

Rendered English unchanged unless the change is the point; new or changed values went through the
voice pass; key in the right file with the right prefix; no `#`, no exact matches, no duplicate keys; no new literal in a component, helper,
toast, aria attribute, or page title; `pnpm lint:copy` clean.
