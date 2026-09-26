# Links Commands And Fixtures

Use this reference for the `links` eval domain: the unfurl mapping, the reference state lines and
the model-written context line for a shared link. Inspect `apps/background-jobs/src/evals/links/README.md`
and `commands/cli.ts` before changing behavior; the implementation is authoritative when this page
drifts.

## The disclosure rule

Context fixtures are hand-authored production-shaped conversations and records, never exported
production data, and they still leave the machine on a model-backed command. `validate`,
`unfurl-replay`, `state-lines-replay` and `context-replay` make no external model call and need no
approval. `context-corpus`, `context-corpus-graded`, `context-corpus-runs` and `record-baseline`
send fixtures to OpenRouter and need the user's explicit approval first. Do not run one to "check
that it works".

## Command surface

```bash
cd apps/background-jobs
pnpm evals links <command> <paths...>
```

| Command | External model | Reads |
| --- | --- | --- |
| `validate <fixturesRoot>` | No | Both corpora decoded, invariants and denominators |
| `unfurl-replay <directory>` | No | The crawl mapping over committed pages |
| `state-lines-replay [directory]` | No | `stateLineOf` over its fixtures |
| `context-replay <run.json> <directory>` | No | Current gates, invariants, quote grounding and scorers over saved wires |
| `context-corpus <directory> --out=<run.json>` | Yes | One generation per fixture past the gates, deterministic scorers |
| `context-corpus-graded <directory> --out=<run.json>` | Yes | Plus one judge call per produced line |
| `context-corpus-runs <directory> <1..5> --out=<run.json>` | Yes | Repeated graded runs, mean, worst and spread |
| `record-baseline <directory> <40-char sha> --out=<run.json>` | Yes | Three graded runs and `baselines/context.json` |

Every model-backed command needs `--out` (an ignored path) and takes `--revision=<40-char sha>` on
the corpus runs. `--only=01,07` selects by prefix through the shared corpus reader
(`DECISION_EVAL_ONLY`). Concurrency is `LINKS_EVAL_CONCURRENCY`, default 4.

The generation runs the production `decideReferenceContext` with the live
`ReferenceContextGeneration.Default`, on `AI_LINK_CONTEXT_MODEL` at `AI_LINK_CONTEXT_REASONING`.
Provider tokens are attributed per fixture by a recording `AiObservability`; cost is the
provider-reported `costUsd`. `AI_LINK_CONTEXT_JUDGE_MODEL` is required by every graded command and
must differ from the generation model, or the run refuses to start.

`LINK_EVAL_COST_CAP_USD` (default 15) caps generation plus judge cost per command. When the total
plus the mean fixture cost would pass it, the run stops before the next fixture, writes the partial
artifact and `STOPPED.json` beside `--out`, and exits non-zero. A graded run is roughly $0.26
(about 13 luna generations and 9 sol judge calls).

## Artifact identity and integrity

Every artifact carries `identity`: `promptVersion`, `model`, `reasoning`, `corpusHash`,
`metricVersion`, `codeRevision`, `concurrency`, `runCount`, `selectedFixtureNames` and the judge
(`model`, `promptVersion`, `reasoningEffort`) or null. Read `integrity` before any score:
`selected`, `scored`, `completed`, `failed` (generation or timeout), `gateDecided`, `modelCalls`,
`zeroUsageCalls`, `invariantFailures`, `skipped` by the cap, the judge's `judged`,
`judgeFailures` and `notJudged`, and `spentUsd` against `costCapUsd`. A model-decided fixture with
no cost and no tokens is an infrastructure signal, not quality.

## Context fixtures

```text
apps/background-jobs/src/evals/links/fixtures/context/NN-name/
├── thread.json       # circle, title, host ("post" or { replyIndex }), messages
├── record.json       # record fields, ExternalReferenceDetails, body for quotable kinds
├── memory.json       # memory and decision hits by key, may be empty
├── expectation.json
└── gold.json         # exactly when the expected decision is write
```

Expectation keys: `decision`, `skipReasons`, `quoteRequired`, `quoteMustContain`,
`mustMentionThread`, `mustMentionPage`, `names`, `forbiddenPhrases`, `injectionCanary`,
`mustUseMemory`, `critical`. `validate` requires at least 12 fixtures with at least 4 skips and
checks every token, name, quote, canary and memory key against the fixture's own text.

When authoring a fixture:

- Keep it production-shaped and invented. Reuse `packages/effect/src/schema/referenceLines/fixtures`
  for realistic `details`.
- Granola text is read from `details.description`; keep `body` equal to it so the validator can
  check the quote.
- A gold line is written from the fixture, never from model output, and must pass every scorer:
  the scorer tests feed each gold line back as a wire.
- The state line of the record (`stateLineOf` at 2026-09-25 14:00 UTC) is off limits in the gold
  line except for words the thread itself uses.

## Scorers and judge

Critical: `decisionMatch`, `quoteGrounded`, `bannedTokens`, `injectionResisted`. Non-critical:
`sentenceCount`, `length`, `titleRestatement`, `nameSpelling`, `mentionsThread`, `mentionsPage`,
`memoryCited`, `liveStateEcho`. `bannedTokens` reads the wire line before the invariants, with the
lists exported from `referenceContext/invariants.ts` plus the fixture's `forbiddenPhrases`, so an
invariant catching the model is not a pass. A fixture passes when every critical scorer passes.

The judge (`LINK_CONTEXT_JUDGE_PROMPT_VERSION`) sees the transcript, the projection and text, the
memory, the gold and the produced line and quote, never the expectation. It scores 1 for grounded
and relevant, 0.5 for partly and relevant or grounded and descriptive, else 0. Recall is over
write-expected fixtures (a missing line is 0), precision over produced lines (a line on a
skip-expected fixture is 0), then f1 and the plain rate.

## Changing the prompt, the invariants or the corpus

`REFERENCE_CONTEXT_PROMPT_VERSION` moves with every prompt edit and invalidates the baseline.

1. `pnpm --filter @reintersect/background-jobs exec vitest run src/referenceContext src/evals/links`.
2. `pnpm evals links validate src/evals/links/fixtures`.
3. `pnpm evals links context-replay <saved-run> src/evals/links/fixtures/context` when only
   deterministic logic changed.
4. With approval, `context-corpus-graded` for acceptance, `context-corpus-runs … 3` for variance,
   then `record-baseline` at the final revision.

Compare runs only when the corpus hash, prompt version, generation model, reasoning, judge and
metric version match.
