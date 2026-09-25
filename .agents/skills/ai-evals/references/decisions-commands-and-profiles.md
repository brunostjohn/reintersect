# Decisions Commands And Profiles

Use this reference only for the Decisions eval domain. The command implementation and profile
source remain authoritative.

## Contents

- Commands
- Model boundary and output
- Fast extraction profiles
- Model settings and work budget
- Workflow selection

## Commands

Run from `apps/background-jobs`:

```bash
pnpm evals decisions validate-corpus src/evals/decisions/fixtures/extraction
pnpm evals decisions validate-compose-corpus src/evals/decisions/fixtures/composition
pnpm evals decisions replay /path/to/saved-run.json src/evals/decisions/fixtures/extraction
pnpm evals decisions rescore-graph /path/to/saved-run.json /path/to/saved-rejudge.json src/evals/decisions/fixtures/extraction
pnpm evals decisions record-baseline /path/to/saved-baseline-run.json
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction smoke
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction candidate
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction baseline
infisical run --env=dev -- pnpm evals decisions extract-corpus-runs-graded src/evals/decisions/fixtures/extraction 3
infisical run --env=dev -- pnpm evals decisions compose-corpus src/evals/decisions/fixtures/composition
infisical run --env=dev -- pnpm evals decisions compose-corpus-standalone src/evals/decisions/fixtures/composition
infisical run --env=dev -- pnpm evals decisions rejudge /path/to/saved-run.json src/evals/decisions/fixtures/extraction
```

The full command grammar lives in
`apps/background-jobs/src/evals/decisions/commands/cli.ts`. Inspect it rather than inferring
arguments from a similarly named command.

## Model boundary and output

`validate-*`, `replay`, `rescore-graph`, `record-baseline`, and the current `render` path make no
model calls and need no model credentials. `record-baseline` projects a saved `baseline`-profile
artifact into the compact committed record under
`apps/background-jobs/src/evals/decisions/baselines/`; it rejects other profiles and ungraded
artifacts. Extraction, composition, profiles, corpus runs, and `rejudge` are
model-backed and require `infisical run --env=dev` for the OpenRouter key; without it they fail
with `Missing data at AI_KEY`.

Model-backed runs cost money, take minutes, and disclose fixture content to the configured external
models. Obtain explicit user approval first.

When the run environment carries the PostHog credentials (`POSTHOG_API_TOKEN` and
`POSTHOG_PERSONAL_API_KEY`, both present in the Infisical dev env), a model-backed run also sends
every prompt and output to PostHog LLM analytics, tagged `source: eval` with the eval run id as
`$ai_session_id` and one trace per corpus case; without them capture is a no-op.
`POSTHOG_AI_PRIVACY_MODE=true` keeps fixture content out of PostHog while still recording tokens,
cost, and latency.

Write raw output to an ignored location. Large session JSON belongs under a gitignored experiment
directory or approved private storage, not committed source.

## Fast extraction profiles

Use `apps/background-jobs/src/evals/decisions/runs/profiles.ts` as the single source of truth.

| Profile | Fixtures | Extraction runs | Graph grading | Intended use |
| --- | --- | ---: | --- | --- |
| `smoke` | Fixed thirteen-fixture set | 1 | No | Fast prompt diagnosis |
| `candidate` | All discovered fixtures | 1 | Yes | Candidate acceptance |
| `baseline` | All discovered fixtures | 3 | Every run | Final prompt or model baseline and variance |

The smoke set preserves the 13/17, 37/38, and 43/44 counterfactual pairs, and 51 checks the 👍
closeout beside 13. Named profiles reject `--only`; use the ad hoc extraction commands when a
partial corpus is intentional.

The extraction corpus has 53 fixtures: 42 decided and 11 insufficient. Fixtures 51 to 53 cover
reactions and custom emoji: a 👍 closeout counterfactual of 13, a `:ship_it:` approval read through
the `customEmoji` legend, and a reaction-only write-up that must stay insufficient. An expectation
may set `forbiddenStatementIncludes`, which fails when any extracted statement contains the text;
52 uses it to keep the shortcode out of statements.

The emoji work moved `DECISION_GATHER_VERSION` and `EXTRACTION_PROMPT_VERSION` to `2026-09-25.1`
and `DECISION_EVAL_METRICS_VERSION` to `2026-09-25.1`, and the corpus changed, so the recorded
extraction baseline in `apps/background-jobs/src/evals/decisions/baselines/` is stale. Re-record it
with a fresh `baseline` profile run and `record-baseline`. That run is model-backed, costs money,
and sends fixture content to external providers, so it needs explicit approval first.

Candidate and baseline profiles add judge calls for every eligible decided fixture. A baseline
therefore costs three extraction passes and three judged passes. Overlap reduces wall-clock time,
not model calls or token cost. Do not call a partial or replayed artifact a baseline.

Profile artifacts record the selected fixtures, run count, grading flag, extraction prompt, model
and reasoning, plus judge prompt and model when enabled.

## Model settings and work budget

Set reasoning explicitly for model comparisons:

- `AI_DECISION_EXTRACTION_REASONING` defaults to `medium`.
- `AI_DECISION_COMPOSITION_REASONING` defaults to `medium`.
- `AI_DECISION_JUDGE_REASONING` defaults to `none`.

Usage includes calls; input, cached-input, output, reasoning, and total tokens; and OpenRouter's
provider-reported `costUsd`. Aggregate cost stays `null` if any completed response omits cost.

Extraction and judging share one bounded model-work budget, defaulting to eight through
`DECISION_EVAL_CONCURRENCY`. Judging run one starts after extraction run one completes while later
extraction can proceed. Separate loops must not each create a full budget of calls. Judge failures
remain visible without cancelling later extraction, and returned run ordering stays deterministic.

## Workflow selection

| Need | Use |
| --- | --- |
| Fixture or schema decode check | `validate-corpus` or `validate-compose-corpus` |
| Fast prompt diagnosis | `extract-corpus-profile ... smoke` |
| Candidate acceptance | `extract-corpus-profile ... candidate` |
| Final prompt or model baseline | `extract-corpus-profile ... baseline` |
| Assertion, grounding, normalization, or schema change | `replay <saved-run> ...` first |
| Graph-score implementation change | `rescore-graph <saved-run> <saved-rejudge> ...` |
| Judge prompt or model change | `rejudge <saved-run> ...` |
| Model variance | A fresh `baseline` only |

Validate both corpora before a model-backed baseline. Then use the general eval plan to record
configuration identity, privacy approval, acceptance, and rollback criteria.
