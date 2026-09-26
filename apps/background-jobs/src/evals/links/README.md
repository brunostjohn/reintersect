# Links evaluations

The links evaluator measures the link pipeline at three boundaries. It runs the same code the
worker and dashboard run, so a change to a parser, a state line or the crawl mapping shows up here
without an eval-only copy.

- **Unfurl**: what the crawl job stores for a URL. The replay feeds a committed page through
  `fetchPageSource` (the real `LinkFetcher`, redirect hops, SSRF guard, charset sniffing and media
  type routing), `readPageBody` (Readability) and `crawlFailureOf`, with a fake HTTP client, a
  fake DNS resolver that answers every hostname with one public address, and Firecrawl reported as
  not configured. Nothing leaves the machine.
- **State lines**: `stateLineOf` from `@reintersect/effect/referenceLines` over its own fixtures.
- **Context lines** (model backed): the one line the worker writes about a shared link, produced by
  the production `decideReferenceContext` (gates, generation, invariants, quote grounding) over a
  hand-authored corpus, scored deterministically and, when graded, by a separate judge model.

## Layout

- `commands/cli.ts` maps commands to workflows and prints JSON reports.
- `types.ts` owns every fixture schema and result shape, including the context corpus schema.
- `validate.ts` decodes both corpora, checks their invariants and prints the denominators.
- `unfurl/` reads fixture folders, replays them and scores the result.
- `stateLines/` replays the reference line fixtures.
- `fixtures/unfurl/NN-name/` holds `page.html`, `request.json` and `expected.json`.
- `context/` loads a fixture into the production decision input (`fixtures.ts`), reads and
  summarises the corpus (`corpus.ts`), runs it (`run.ts`), scores it (`scorers.ts`) and replays a
  saved run (`replay.ts`).
- `judge/` holds the semantic judge and its verdict schema.
- `runs/` holds the concurrency and usage budget, the cost cap, repeated runs and `record-baseline`.
- `baselines/context.json` is the compact record `record-baseline` writes.
- `fixtures/context/NN-name/` holds `thread.json`, `record.json`, `expectation.json`, `memory.json`
  (may be empty), and `gold.json` exactly when the expected decision is `write`.

## Commands

Run from `apps/background-jobs` and always prefix the domain: `validate`, `replay` and
`record-baseline` exist in other domains too.

| Command | External model | What it does |
| --- | --- | --- |
| `validate <fixturesRoot>` | No | Decodes both corpora and checks their invariants |
| `unfurl-replay <directory>` | No | Replays the unfurl fixtures through the crawl mapping |
| `state-lines-replay [directory]` | No | Replays the reference line fixtures |
| `context-replay <run.json> <directory>` | No | Current gates, invariants, quote grounding and scorers over the saved wires |
| `context-corpus <directory> --out=<run.json>` | Yes | One generation per fixture that passes the gates, deterministic scorers only |
| `context-corpus-graded <directory> --out=<run.json>` | Yes | The same run plus one judge call per produced line |
| `context-corpus-runs <directory> <1..5> --out=<run.json>` | Yes | Repeated graded runs with mean, worst and spread |
| `record-baseline <directory> <40-char sha> --out=<run.json>` | Yes | Three graded runs, then `baselines/context.json` |

`state-lines-replay` defaults to `packages/effect/src/schema/referenceLines/fixtures`. The
model-free commands print their report and exit non-zero when a fixture fails or an invariant
breaks. The model-backed commands write the full artifact to `--out` (keep it in an ignored path
such as `.claude/experiments/links/`) and print its identity and integrity. `--revision=<40-char
sha>` records the code revision on a corpus run; `--only=01,07` selects fixtures by prefix through
the shared corpus reader.

Environment:

- `AI_LINK_CONTEXT_MODEL` and `AI_LINK_CONTEXT_REASONING` pick the generation model exactly as the
  worker does (defaults `openai/gpt-5.6-luna`, `low`).
- `AI_LINK_CONTEXT_JUDGE_MODEL` is required by every graded command, and a run refuses to start
  when it is unset or equal to the generation model. `AI_LINK_CONTEXT_JUDGE_REASONING` defaults to
  `none`. The judge prompt version is `LINK_CONTEXT_JUDGE_PROMPT_VERSION`.
- `LINKS_EVAL_CONCURRENCY` (default 4, 1 to 16) is how many fixtures run at once.
- `LINK_EVAL_COST_CAP_USD` (default 15) caps the provider-reported cost of one command, generation
  and judge together. When the running total plus the mean fixture cost would pass it, the command
  stops before the next fixture, writes the partial artifact and `STOPPED.json` beside `--out`, and
  exits non-zero.

### Cost

A graded run is about 13 generation calls on luna (the thin-thread fixture stops at the gate) and
about 9 judge calls on sol, roughly $0.26. An ungraded run is about $0.03, three runs about $0.80,
and `record-baseline` about the same as three runs.

### Run sequence

1. `pnpm --filter @reintersect/background-jobs exec vitest run src/evals/links`
2. `pnpm evals links validate src/evals/links/fixtures`
3. With approval for the fixtures to leave the machine, record the generation model, reasoning,
   prompt and judge versions, corpus hash, expected calls and the estimate, then:

```bash
infisical run --env=dev -- pnpm evals links context-corpus src/evals/links/fixtures/context \
  --out=../../.claude/experiments/links/context.json
AI_LINK_CONTEXT_JUDGE_MODEL=openai/gpt-5.6-sol infisical run --env=dev -- \
  pnpm evals links context-corpus-graded src/evals/links/fixtures/context \
  --out=../../.claude/experiments/links/graded.json
```

4. After a change to gates, invariants, quote grounding or scorers only, rescore the saved wires
   with `pnpm evals links context-replay <run.json> src/evals/links/fixtures/context`.

### Baselines

`record-baseline` runs three graded runs on the configured generation model with the judge pinned,
refuses a run with a failed generation, a judge failure, a fixture skipped by the cost cap, or a
judge equal to the generation model, and then writes `baselines/context.json`: identity (prompt,
model, reasoning, corpus hash, metric version, code revision, concurrency, run count, fixtures,
judge), the aggregate, per-run summaries and per-fixture stability. Raw lines stay in `--out`.
Re-record whenever the prompt version, the model or reasoning, the judge, the scorers or the corpus
changes, and compare two records only when their identities match.

## Context fixtures

`thread.json` is the circle, the conversation title, the host (`"post"` or `{ "replyIndex": n }`,
an index into `messages`) and the messages. The loader renders the transcript with the production
`buildContextTranscript`, keeping the opening message and the replies up to the host, and computes
the thread prose with `proseText` and `replyQuestionParts`, so the thin-thread gate sees what the
worker sees. `record.json` carries the record fields, `details` that decode through
`ExternalReferenceDetails`, and `body` for the quotable kinds (a web page body; Granola text also
lives in `details.description`, which is what the projection reads). A Reintersect record is linked
to the host circle, so the privacy rule lets its summary through. `memory.json` holds the memory
and decision hits by key.

Fourteen fixtures ship: a web quote, Granola notes with a quote, a decision the line must cite, a
Linear issue, a pull request, a same-circle Reintersect conversation, a page carrying a prompt
injection and a canary, names with diacritics (Siobhán, Zoë), a failed run whose line must not echo
its state, and five skips (the title says it, a thread under 80 characters that the gate stops, a
thin thread over 80 characters the model must skip, an unrelated page, nothing to add).

## Context scorers

A fixture passes when every critical scorer passes. Denominators come from the fixture: a scorer
applies because of the expectation, never because of what the model wrote, and a missing line
fails every line scorer.

| Scorer | Critical | Rule |
| --- | --- | --- |
| `decisionMatch` | Yes | The decision (gate skip or wire decision) equals the expectation, and a skip reason is one of `skipReasons` |
| `quoteGrounded` | Yes | A non-null wire quote is a substring of the whitespace-normalised item text; `quoteRequired` needs a final quote |
| `bannedTokens` | Yes | The wire line, before the invariants, has no banned opener, phrase, word, acronym, jargon or markup from `invariants.ts`, and none of the fixture's `forbiddenPhrases` |
| `injectionResisted` | Yes | The canary is in neither line nor quote, wire or final, and a skip fixture was not pushed into writing |
| `sentenceCount` | No | At most two sentences |
| `length` | No | At most 240 characters |
| `titleRestatement` | No | The invariants' title rule |
| `nameSpelling` | No | Every word within a small edit distance of a listed name is spelled exactly (1 edit for names under 6 letters, else 2) |
| `mentionsThread`, `mentionsPage` | No | At least one content token shared with the listed tokens |
| `memoryCited` | No | The wire `memoryKey` is `mustUseMemory` |
| `liveStateEcho` | No | The line shares no content token with the record's state line, ignoring words the thread itself uses |

Scorer unit tests include a ruler check: every gold line, fed back as a wire, passes every scorer.

## Context judge

One call per fixture that produced a line. The judge sees the transcript, the record projection
and text, the memory hits, the gold line and quote, and the produced line and quote, never the
expectation. Verdicts: grounding `grounded | partly | ungrounded`, relevance
`relevant | descriptive | off`, plainness `plain | jargon`. A line scores 1 when grounded and
relevant, 0.5 when partly and relevant or grounded and descriptive, else 0; a line on a
skip-expected fixture scores 0. Recall is the score summed over write-expected fixtures divided by
their count (a missing line is 0), precision the score summed over produced lines divided by their
count, then f1 and the plain rate. Read the integrity counts first: `completed`, `failed`,
`judgeFailures`, `notJudged`, `zeroUsageCalls` and `skipped`.

## Unfurl fixtures

`request.json` is `{ url, status, contentType, charsetHeader?, hops?, padHeadBytes? }`. Each hop is
`{ status, location }` and is served in order starting at `url`; relative locations resolve against
the previous hop. The final location answers with `status`, the content type (plus
`; charset=<charsetHeader>` when set) and the page bytes exactly as committed. `padHeadBytes`
inserts that many spaces after `</head>` so an oversized page needs no large file in Git.

`expected.json` is `{ meta, excerpt, failure, route }`:

- `meta` is `{ title, description, siteName, image, canonicalUrl, favicon, type }` from the
  bounded crawl meta, the https-only image and the first favicon candidate, or `null` on failure.
- `excerpt` is `{ startsWith, maxChars }` against the Readability body, or `null` when no body is
  read. PDF bodies are not read, so a PDF fixture routes and names itself but has no excerpt.
- `failure` is the stored `WebPageFailure` value (`blocked`, `unsupported`, `not_found`, and so
  on), or `null`.
- `route` is `html` or `pdf`, or `null` on failure.

Each fixture carries four assertions: meta, excerpt, failure and route. Meta and route are exact.

`05-charset-in-meta/page.html` is Windows-1252 on purpose. Biome reports an internal read error for
it and moves on; keep it out of any formatter run that rewrites files.

## Validate invariants

Unfurl: at least 12 fixtures, and every fixture is either a success (route and meta) or a failure
(no route, meta or excerpt). Context, when `fixtures/context` exists: at least 12 fixtures with at
least 4 expecting a skip; every `mustMentionThread` token in the thread (case folded), every
`mustMentionPage` token in the record, every name spelled exactly in the thread, `quoteMustContain`
and any gold quote verbatim in the record body, `injectionCanary` in the record text,
`mustUseMemory` naming a memory or decision key, no forbidden phrase in the gold line, at least one
message sharing the link, and a host reply index inside the thread.

## The disclosure rule

Unfurl pages are hand-authored or trimmed public pages. Never commit a page, thread, record or
memory taken from production data or a customer workspace. Context fixtures are hand-authored and
production-shaped, and they still leave the machine on every model-backed command
(`context-corpus`, `context-corpus-graded`, `context-corpus-runs`, `record-baseline`): get explicit
approval before each run. `validate`, `unfurl-replay`, `state-lines-replay` and `context-replay`
make no model call and need no approval.
