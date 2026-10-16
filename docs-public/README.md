# Reintersect developer docs

Public Mintlify site for people and coding agents building Reintersect apps with
`@reintersect/sdk`: blocks, the component catalog, references, slash commands, message actions,
events, agent tools, MCP, hosting, CI, the Effect API and the HTTP API. The internal engineering
handbook lives in `docs/`; keep the two separate.

The site isn't deployed yet. The Mintlify project, its domain and DNS are set up separately.

## Run locally

Run from this directory:

```sh
mint dev
mint validate
mint broken-links
node scripts/check-sdk-imports.mjs
```

`scripts/check-sdk-imports.mjs` reads every `@reintersect/sdk*` import in the pages' code blocks and
fails when a name isn't exported by that entry point of `packages/sdk` (resolved through the SDK's
`tsconfig.json` paths). Run it after changing SDK exports or examples.

`mint validate` reports only the first MDX parse error per file, so run it until it prints
`success build validation passed`.

## Layout

| Path | Contents |
| --- | --- |
| `docs.json` | Navigation, theme, colours, fonts, banner and API settings. Every page must be listed here to appear in the sidebar. |
| `index.mdx`, `quickstart.mdx` | Get started. |
| `concepts/` | Apps and installs, install, consent and reach, composition, environment and install config. |
| `blocks/` | Block guide: state, actions, viewer inputs, sections and forms, audience, rendering, limits. |
| `components/` | The catalog, one page per group. |
| `recipes/` | One page per recipe in `@reintersect/sdk/recipes`. |
| `references/` | URL references: patterns, resolving, search, updates, domain verification. |
| `events/`, `webhooks-and-security.mdx` | Lifecycle events and delivery security. |
| `commands.mdx`, `message-actions.mdx`, `writing-to-circles.mdx` | Slash commands, message menu items, replies and app streams. |
| `search-and-memories.mdx`, `agents.mdx`, `agent-builder.mdx` | Search objects and memories, how agents use apps, the agent builder. |
| `mcp/` | MCP servers, authentication, server handlers. |
| `hosting/`, `ci.mdx`, `testing.mdx` | Hosting, routes, previews, the GitHub Action and testing. |
| `effect.mdx`, `effect/` | The Effect tab: overview, handlers and schemas, blocks and references, commands and events, deferred answers, services and layers, errors, client and streams, testing. |
| `reference/` | CLI, SDK entry points, client, manifest, scopes, raw delivery protocol. |
| `api-reference/` | Manual MDX endpoint pages (no OpenAPI spec yet), grouped by area, plus every error tag. |
| `snippets/intended-api.mdx` | The developer preview note for agents reading page Markdown. |
| `logo/`, `favicon.svg` | Brand assets. See [Brand](#brand). |
| `style.css`, `fonts/` | Geist Mono for code, self-hosted with its licence. |
| `scripts/` | Docs checks. |

## Conventions

- Voice: plain and concrete, second person, contractions, sentence-case headings. No em or en
  dashes. Always write "Reintersect" in full. The link feature is called "references" ("Teach
  Reintersect your links"); don't use Slack's term for link previews anywhere.
- Schemas in Promise examples use Zod, the default in templates. Where a page lists the
  alternatives, Zod comes first, then ArkType, then Valibot. Effect examples use Effect Schema.
- A bare `<placeholder>` in prose is parsed as an unclosed JSX tag and breaks the build. Escape it as
  `\<placeholder>` or put it in inline code.
- Internal links are root-relative without extensions, such as `/blocks/overview`.
- Every code block has a language.
- Every example matches the SDK in `packages/sdk`; examples prefer the code `create-reintersect` and
  the recipes generate. Don't document helpers that aren't exported.
- Pages and groups have no icons. The sidebar is text, and cards on the home page link without
  icons. Keep `icon` out of new pages' frontmatter.
- A guide that has an Effect counterpart links to it with a short "Using Effect?" line.

## Design

The theme is `palm` with the product's colours: violet `#773AED` (`#9068F7` in dark mode) for links
and the active item, and the dashboard's zinc ink `#09090B` as the dark background. Text is Geist,
loaded by Mintlify from Google Fonts; code is Geist Mono from `fonts/`. Keep further styling in
`docs.json` where Mintlify supports it, and keep `style.css` small.

## Brand

`logo/light.svg` and `logo/dark.svg` are the product's lockup, the paths of
`apps/dashboard/src/lib/components/LogoWithText.svelte`, followed by a "Developers" label converted
to paths from Geist Medium. The lockup is ink `#09090B` on light and `#FAFAFA` on dark; the label is
`#71717A` and `#A1A1AA`. `favicon.svg` is a copy of `apps/dashboard/static/favicon.svg`. Regenerate
these from the product files when the brand changes; never draw a mark by hand or reference a web
font from an SVG.

## Developer preview note

The `banner` in `docs.json` tells readers that apps are in developer preview. Pages that document SDK
surface also import `snippets/intended-api.mdx`, which shows the same note only in the Markdown that
agents read. At general release, remove the `banner`, then empty the snippet or delete the import
and the `<IntendedApi />` line from each page.

## Component previews

Each component and recipe has a placeholder where a rendered preview will go:

```mdx
{/* preview: Badge | rendered preview, static render and agent text embed */}
```

The plan is to render each component's example through the real block renderer in three modes
(interactive, read-only, agent text) and embed the output at the marker. Find every marker with:

```sh
grep -rn "{/\* preview:" .
```

## Keeping the docs in sync

Update these pages in the same PR as any change to:

- `@reintersect/sdk` entry points, component props, recipes or the CLI, including the Effect entry
  points and the `effect/` pages.
- The manifest, scopes, events, delivery protocol or `/v0` endpoints for apps.
- Catalog limits (`BLOCK_UI_LIMITS`) or hosted runtime limits.

AI tools read this site too: Mintlify serves `llms.txt` and per-page Markdown, and the contextual
menu offers copy-to-agent options. Keep examples complete enough to paste.
