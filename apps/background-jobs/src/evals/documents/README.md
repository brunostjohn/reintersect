# Document summary evaluations

The documents evaluator picks the cheapest model that writes acceptable file summaries. Production
makes one structured call per document per derivation revision and stores `summary` (60 to 120
words), `shortSummary` (at most 20 words) and `topics` (at most 8). The prompt, input schema, output
schema and output-token cap live in `#assets/documentSummary.prompt`, so the eval and the worker run
the same contract and a prompt change moves the score without an eval-only copy.

## Layout

- `fixtures/summaries/<NN-id>/` holds fourteen synthetic cases. `input.json` is the production input
  (`fileName`, `kind`, `outline` of parts with character counts, and a `sample` of at most 12 KiB);
  `gold.json` holds the `slice`, `mustMention` facts, `mustNotClaim` traps, `shortMustMention` facts
  and the `length` rules. Every case is hand-written; none is derived from production content.
- `fixtures.ts` decodes and checks the corpus and hashes each fixture; `scoring.ts` owns the
  deterministic checks; `run.ts`, `judge.ts` and `judgePrompt.ts` are the two model-backed stages;
  `catalog.ts` reads the OpenRouter price list; `compare.ts` and `render.ts` build the table;
  `commands/cli.ts` maps commands to workflows.

## What is measured

| Measure | Grader | Denominator |
| --- | --- | --- |
| Invalid (malformed after two retries) and failed calls | code | fixtures |
| Repairs (malformed outputs that a retry fixed) | code | fixtures |
| Length pass: summary words within the gold band, short summary within its cap, 1 to 8 topics | code | fixtures |
| Trap hits: any `mustNotClaim` phrase found case-insensitively on word boundaries | code | traps |
| Style: file name, "this document" style self-reference, markdown | code | fixtures |
| Coverage: `mustMention` covered 1, partial 0.5 | judge | all gold facts, missing output scores 0 |
| Short coverage: `shortMustMention` in `shortSummary` | judge | all short facts |
| Support: supported 1, minor 0.5, unsupported 0 | judge | fixtures |
| Judged trap claims: a trap asserted in any wording | judge | traps |
| Short summary useful | judge | fixtures |
| Tokens, provider cost, latency | usage | completed calls |

A row is acceptable when it has no invalid or failed calls, no unjudged fixtures, zero trap hits by
either grader, coverage at least 80%, short coverage at least 75%, support at least 90%, length pass
at least 85%, and style violations on at most one fixture. The thresholds live in
`DOCUMENTS_ACCEPTANCE` in `compare.ts`.

Cost per 1,000 documents is reported three ways: `$/1k run` from the catalog price and the corpus
mean tokens, `$/1k prov` from the provider-reported cost, and `$/1k prod`, which uses the catalog
price at 3,600 input tokens (a full 12 KiB sample plus instructions) and the measured output tokens.
Rows sort by `$/1k prod` because corpus samples are shorter than the production cap. OpenRouter
counts reasoning inside output tokens, so a reasoning setting shows up directly in the cost.

## Bake-off

Run from `apps/background-jobs`. Keep artifacts in the ignored `.claude/experiments/` directory.
`validate`, `candidates` and `compare` make no model calls; `run` and `judge` call OpenRouter on
the Reintersect key and need `AI_KEY`. The fixtures are synthetic, so no private content leaves the
machine.

```bash
OUT=../../.claude/experiments/document-summaries
pnpm evals documents validate src/evals/documents/fixtures/summaries
pnpm evals documents candidates --catalog=$OUT/catalog.json --limit=40
pnpm evals documents run src/evals/documents/fixtures/summaries --model=<id> --out=$OUT/run-<slug>.json [--reasoning=minimal]
pnpm evals documents judge $OUT/run-<slug>.json --judge=<judge id> --out=$OUT/judge-<slug>.json
pnpm evals documents compare $OUT/judge-*.json --catalog=$OUT/catalog.json --out=$OUT/comparison.json
```

Repeat `run` and `judge` for every candidate, keep the judge model and reasoning fixed across the
bake-off, and compare only artifacts that share the corpus hash and prompt version (`compare` prints
`comparable: no` otherwise). `--only=<prefix>` narrows `run` to matching fixtures;
`DECISION_EVAL_CONCURRENCY` sets parallel calls (default 8). Inspect the failing fixtures of the
cheapest acceptable row before adopting it, and rerun it once to see run-to-run spread.

## Cost of a candidate run

`validate` reports about 6,500 sample tokens over the fourteen fixtures. With about 700 tokens of
instructions and outline each, a run sends about 1,200 input tokens and receives about 250 output
tokens per fixture, before reasoning:

```text
run cost   = 14 x (1,200 x prompt price + 250 x completion price)
judge cost = 14 x (1,900 x judge prompt price + 400 x judge completion price)
```

At USD 0.10 and 0.40 per million tokens a run costs about USD 0.003; at USD 1 and 4 per million,
about USD 0.03. A judge at USD 1.25 and 10 per million costs about USD 0.09 per artifact. Replace
the estimate with the measured `summary.usage` of the first run before planning repeats.
