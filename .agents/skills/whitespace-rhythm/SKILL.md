---
name: whitespace-rhythm
description: House blank-line and clustering conventions for TypeScript, Effect, and Svelte code. Blank lines partition function bodies into purpose-groups; related statements pack. Use when writing or reviewing any source file so vertical rhythm matches the human-written corpus, and run scripts/check-whitespace.mjs on touched files before handoff.
---

# Whitespace Rhythm

Blank lines are structure, not decoration. The human-written corpus uses them to
separate phases of a function and to pack related lines into visual units. Match
these rules exactly; they were measured against the existing codebase, not
invented. The mechanical subset is enforced by `node scripts/check-whitespace.mjs
<files...>` (root script: `pnpm lint:whitespace`); the rest is applied in review.

## Hard rules (linted)

- **R0 — never two consecutive blank lines.** Zero files in the corpus contain a
  double blank. One blank line is the only separator, everywhere.
- **R7 — script tags stay tight.** In Svelte files, no blank line directly after
  `<script>` or directly before `</script>`.
- **R1 — service acquisition block, then blank.** In `Effect.gen` / `Effect.fn`
  bodies, the leading run of `yield*` service acquisitions is one packed block
  with a blank line after it before the first operation. Absolute at two or more
  acquisitions; a single acquisition still takes the blank when operations
  follow.
- **Imports, then blank.** The import block ends with exactly one blank line
  before the first declaration.
- **Props destructure, then blank.** In Svelte, the `$props()` destructure is
  followed by a blank line before any other statement.

Suppress a false positive on the next line only with `// whitespace-ignore-next`.

## The clustering principle

Every grouping rule below is one instance of a single principle: **blank lines
partition a body into purpose-groups.** Statements that serve one purpose pack
into a block with no internal blanks; a change of purpose takes exactly one
blank line. A reader should be able to caption each block with one sentence,
and a blank line means the next caption would be different.

Pack statements together when:

- they act on the same subject or side-effect target;
- an earlier line produces a value the next line immediately consumes (a
  multi-line query acquisition packs with the `$derived` that reads it);
- they form one phase — a guard run, a setup, a teardown, one loop with the
  bookkeeping it owns.

Separate with one blank when:

- the subject changes, or a new side-effect target appears;
- a phase ends (inputs gathered → decision made → results committed);
- you would summarize the following lines with a different sentence.

Corpus-shaped example — three phases, each packed, one blank between:

```ts
const resolveTarget = (redirectUrl: string, appUrl: string) => {
  const url = new URL(redirectUrl, appUrl);
  const segments = url.pathname.split("/").filter(Boolean);
  const [circlesSegment, circleSlug] = segments;

  if (segments.length !== 4) return;
  if (circlesSegment !== "circles" || !circleSlug) return;

  const permalink = parseReplyPermalinkHash(url.hash);
  return { circleSlug, replyId: permalink?.replyId };
};
```

Counter-example — the same logic with scattered blanks; every blank here lies
about a purpose change, and the guard run is split apart:

```ts
const resolveTarget = (redirectUrl: string, appUrl: string) => {
  const url = new URL(redirectUrl, appUrl);

  const segments = url.pathname.split("/").filter(Boolean);
  const [circlesSegment, circleSlug] = segments;
  if (segments.length !== 4) return;

  if (circlesSegment !== "circles" || !circleSlug) return;
  const permalink = parseReplyPermalinkHash(url.hash);

  return { circleSlug, replyId: permalink?.replyId };
};
```

## Grouping rules (review)

Each rule below instantiates the clustering principle for a recurring
declaration or statement category. R2's mechanical subset is linted.

- **R2 — guard runs pack (partially linted).** Consecutive single-line guards
  (`if (x) return;`-shaped) form one block with no internal blanks and a blank
  after the run. Inside a tight loop body, guards may pack with the payload
  they protect — the whole body is one cluster. The linter flags a blank
  splitting a run of three or more guards.
- **R3 — multi-line declaration, then blank (partially linted).** A declaration
  whose initializer spans multiple lines is followed by a blank line before a
  change of purpose; it may pack directly with the statement that immediately
  consumes it (the producer–consumer pair reads as one cluster), whether that
  consumer is another declaration, a `return`, or a loop over the fresh value.
  The linter flags only the unambiguous case: a multi-line declaration followed
  directly by `if`/`for`/`while` that never mentions the declared name.
- **R5 — hook acquisitions pack.** Consecutive one-line context/hook
  acquisitions (`const auth = useAuthContext();`) form one block with no
  internal blanks.
- **R6 — state clusters.** Related `$state`/`$derived` declarations pack
  together; separate unrelated clusters with one blank line. A `let x = $state`
  and the `$effect`/handlers that own it may sit adjacent when nothing else
  intervenes.
- **R9 — module level.** Exactly one blank line between top-level declarations,
  types, and functions.
- **R10/R11 — comments.** A comment block gets a blank line before it and sits
  directly above its subject with no blank between. (Inline comments require
  explicit approval per AGENTS.md — this rule mostly governs machine-read
  directives.)

## Svelte file shape (R4, R8)

Order `<script>` contents as: imports → `interface Props` + `$props()` →
context/hook acquisitions → state and derived clusters → functions and effects.
One blank line between groups, packed lines within a group. In markup, separate
sibling top-level blocks (elements, `{#if}`, `{#each}`, snippets) with one blank
line; nested markup stays tight.

## Effect function shape

```ts
const publish = Effect.fn("publish")(function* (options: PublishOptions) {
  const database = yield* Database;
  const clock = yield* Clock.Clock;

  if (options.rows.length === 0) return [];

  const now = yield* clock.currentTimeMillis;

  return yield* database.insertAll(stampRows(options.rows, now));
});
```

Acquisitions pack (R1/R5), the guard stands alone with its blank (R2), each
operation phase separates with one blank.

## Checklist

- Every blank line marks a purpose change; every block captions with one
  sentence (clustering principle).
- No double blank lines anywhere (R0).
- Svelte `<script>` opens and closes without adjacent blanks (R7).
- Service acquisitions packed, blank after the block (R1).
- Blank after imports and after the `$props()` destructure.
- Guards, hooks, and state clusters packed; phases separated (R2/R5/R6).
- Multi-line declarations separate from control flow; producer–consumer pairs
  may pack (R3).
- `node scripts/check-whitespace.mjs <touched files>` passes.
