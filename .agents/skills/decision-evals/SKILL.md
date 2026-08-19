---
name: decision-evals
description: Run, read, and change the decision extraction and composition evaluations without drawing false conclusions. Use when changing a decision prompt or schema, recording a baseline, comparing two runs, or adding an eval assertion.
---

# Decision Evals

Model-backed runs cost money and take minutes. Read this before starting one, and before
concluding anything from a number that moved.

## Commands

```bash
cd apps/background-jobs
pnpm evals decisions validate-corpus src/evals/decisions/fixtures/extraction
pnpm evals decisions validate-compose-corpus src/evals/decisions/fixtures/composition
pnpm evals decisions replay /path/to/saved-run.json src/evals/decisions/fixtures/extraction
pnpm evals decisions rescore-graph /path/to/saved-run.json /path/to/saved-rejudge.json src/evals/decisions/fixtures/extraction
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction smoke
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction candidate
infisical run --env=dev -- pnpm evals decisions extract-corpus-profile src/evals/decisions/fixtures/extraction baseline
infisical run --env=dev -- pnpm evals decisions extract-corpus-runs-graded src/evals/decisions/fixtures/extraction 3
infisical run --env=dev -- pnpm evals decisions compose-corpus src/evals/decisions/fixtures/composition
infisical run --env=dev -- pnpm evals decisions compose-corpus-standalone src/evals/decisions/fixtures/composition
infisical run --env=dev -- pnpm evals decisions rejudge /path/to/saved-run.json src/evals/decisions/fixtures/extraction
```

The `validate-*`, `replay`, and `rescore-graph` commands make no model calls and need no
credentials. The profile, composition, and `rejudge` commands are model-backed and need
`infisical run --env=dev` for the OpenRouter key; without it they fail with `Missing data at AI_KEY`.

Write run output somewhere ignored, not into the repo. Raw run JSON is several hundred
thousand lines per session and `.claude/experiments/` is gitignored for that reason.

## Fast extraction profiles

Use `apps/background-jobs/src/evals/decisions/runs/profiles.ts` as the single source of truth for
profile behavior. The `smoke` profile selects a fixed twelve-fixture set that preserves the 13/17,
37/38, and 43/44 counterfactual pairs. Named profiles reject `--only`; use the existing ad hoc
extraction commands when a partial corpus is intentional.

| Profile | Fixtures | Extraction runs | Graph grading | Intended use |
| --- | --- | ---: | --- | --- |
| `smoke` | Fixed twelve-fixture set | 1 | No | Fast prompt iteration |
| `candidate` | All discovered fixtures | 1 | Yes | Candidate prompt acceptance |
| `baseline` | All discovered fixtures | 3 | Yes, every run | Final prompt/model baseline and variance |

Candidate and baseline profiles add semantic judge calls for every eligible decided fixture. A
baseline therefore costs three extraction runs and three judged runs; overlap reduces wall-clock
time but does not reduce model calls or token cost. Every profile artifact records its profile,
selected fixture names, run count, grading flag, extraction prompt version, extraction model and
reasoning effort, and judge prompt version/model when grading is enabled. Do not call a partial or
replayed artifact a baseline.

Set reasoning explicitly when comparing models:

- `AI_DECISION_EXTRACTION_REASONING` controls extraction and defaults to `medium`.
- `AI_DECISION_COMPOSITION_REASONING` controls composition and defaults to `medium`.
- `AI_DECISION_JUDGE_REASONING` controls semantic judging and defaults to `none`.

Fresh artifacts record each active model and reasoning effort. Their usage records include calls,
input/output/total/reasoning/cached-input tokens, and OpenRouter's provider-reported `costUsd`.
Aggregate cost remains `null` if any completed provider response omits cost instead of estimating it.

Extraction and judging overlap at the completed-run boundary: judging run 1 starts only after all
of run 1's extraction results are complete, while run 2 extraction proceeds; the same handoff
repeats for later runs. They share one bounded Effect model-work budget, defaulting to eight via
`DECISION_EVAL_CONCURRENCY`, so separate extraction and judge loops must not create eight calls
each. Judge failures are recorded without cancelling later extraction, and returned run ordering
remains deterministic.

## Choosing a workflow

| Need | Use |
| --- | --- |
| Fixture or schema decode check | `validate-corpus` or `validate-compose-corpus` |
| Prompt iteration | `extract-corpus-profile ... smoke` |
| Candidate prompt acceptance | `extract-corpus-profile ... candidate` |
| Final prompt/model baseline | `extract-corpus-profile ... baseline` |
| Assertion, grounding, normalization, or schema change | `replay <saved-run.json> ...` first |
| Graph-score implementation change | `rescore-graph <saved-run.json> <saved-rejudge.json> ...` |
| Judge prompt/model change | `rejudge <saved-run.json> ...` |
| Model variance measurement | A fresh `baseline` only |

## Zero-model replay

```bash
pnpm evals decisions replay /path/to/saved-run.json src/evals/decisions/fixtures/extraction
```

Replay selects a successful repair wire when a repair completed, otherwise the initial wire. It
decodes and normalizes that wire with the current Decisions schemas and grounding rules, then
recomputes deterministic assertions from the current fixture expectations. It preserves failed or
missing outputs, keeps the assertion denominator tied to the current expectations, and reports
current invalid decodes instead of invoking semantic repair. It records source artifact metadata,
current prompt version, current fixture names, and any version or fixture mismatches.

Replay is a decoder, grounding, normalization, and deterministic-ruler check. It makes zero AI
calls and does not measure current model behavior, prompt quality, model variance, or semantic
graph correctness. Its scores cannot be compared with fresh model-backed runs as if they were new
model results. Replay IDs are newly normalized values; do not combine a replay artifact with stored
judge matches unless their predicted IDs resolve.

## Zero-model graph rescoring

```bash
pnpm evals decisions rescore-graph /path/to/saved-run.json /path/to/saved-rejudge.json src/evals/decisions/fixtures/extraction
```

Rescoring loads normalized predictions from the saved run, stored judge matches from the saved
rejudge artifact, and current gold graphs. It validates every stored gold key and predicted ID
before recomputing `scoreDecisionGraph` and aggregate graph metrics. Unknown keys, changed IDs,
missing matches, and other unresolved references are reported explicitly as stale; they are never
silently discarded and never sent to the judge as a fallback.

Rescoring makes zero AI calls. It measures scoring-code changes against previously judged
alignments; it does not revalidate whether those semantic alignments remain correct. Use
`rejudge` when the judge prompt or judge model changes.

## Four rules, each learned by getting it wrong

### 1. Prompt lines are not free

Adding two lines that collapsed a considerations rule dropped its recall from 0.85 to 0.60.
Attention spent on one instruction is taken from another. Before adding prose, check whether
the schema already makes the mistake unemittable — a closed literal union needs no prose,
and enumerating its values in the prompt only spends budget. Prose should explain how to
*choose* between values, never restate which values exist.

### 2. Check the ruler before believing the number

Every large unexplained move so far has been the measuring instrument, not the model.

- A fixture demanded the substring `cutover`; the model wrote `hard cut over`. Both are
  correct English (*to cut over* is the verb, *a cutover* the noun) and the fixture already
  accepted `dual-write`/`dual write` two lines below. The content was right and better —
  it also correctly kept the review trigger out of the decision statement, which the
  "passing" run had wrong.
- The composition scorer used `Array.filterMap` and returned `Option.none()` when an item
  was absent, so anything the composition *omitted* was skipped rather than failed. It
  graded only what was already there and reported 0.9878.

**The denominator must be a function of the input, never of the model's output.** If a
model can shrink the assertion count by producing less, the score is not measuring quality.

### 3. Never compare across different metric definitions or corpus sizes

A composition macro score fell 0.9878 → 0.7192 and nothing had regressed: 72 attribution
assertions existed that had not existed before. Two numbers are comparable only when the
assertion set, the fixture count and the field semantics are all unchanged. When any of
those move, say so instead of reporting a delta.

The same applies to gold: it was authored conservatively, so predictions that disagree with
it are not automatically wrong.

### 4. Prohibitions cause under-emission, not correct refiling

Telling the model *not* to do something with a field makes it skip the field.

- `NOT where it was proposed` on disposition sources risked empty `dispositionSources`,
  which the bidirectional invariant then hard-fails.
- `never restate a goal the decision statement already carries` produced a 38% goal
  omission rate. Replacing it with a positive redirection — say what the goal makes
  possible — took goals carried from 8/13 to 11/13.

Write the rule as the behaviour you want. Reserve prohibitions for things that must never
appear at all.

## Reading a run

- **Assertion pass rate** is the headline, but a fixture can pass every assertion while the
  graph degrades. Read both.
- **Spread** is the noise band. A move smaller than the metric's own spread across runs is
  not a result. Entity metrics are the noisiest; decision accuracy has been 1.000 with
  spread 0.000 and is the most stable signal in the suite.
- **Gold is the required baseline, not a ceiling.** Nodes absent from gold are enrichment
  candidates, not failures. The integrity summary reports them under `enrichment`; inspect their
  source grounding separately before calling them correct or incorrect.
- **Use recall for baseline completeness.** Precision and F1 still describe exact agreement with
  gold and therefore fall when a prediction adds enrichment. Do not interpret that fall as a
  quality regression without adjudicating the additions.
- **Contributor additions are enrichment.** Every stored contributor authored a cited message,
  so an additional contributor is a real participant gold omitted. The integrity summary keeps
  these additions visible without treating them as failures.
- **Critical integrity means the governing decision is wrong.** Coverage reports missed gold
  nodes and contributors. Enrichment reports additional nodes and contributors. Informational
  counts report source differences and additional entities.
- **Action assertions ignore due text.** Score whether the correct owner has the correct work;
  deadlines and relative schedules are not extraction-quality gates.

## Rate limiting corrupts runs and looks like a regression

HTTP 429s produced assertions 0.721 and 11/32 — a catastrophic-looking result caused
entirely by throttling. Two tells:

- **elapsed time goes UP while token usage goes DOWN**
- the stderr progress log does **not** carry HTTP errors; only the result JSON does

Retry handling lives in `apps/background-jobs/src/evals/corpus.ts` (`EVAL_MODEL_RETRY`,
exponential with jitter, capped delay, bounded total budget, `whileInput` on a transient
matcher). Concurrency defaults to 8; 12 exceeds the OpenRouter limit. If a run looks
catastrophic, check elapsed-vs-tokens before touching a prompt.

## Changing a prompt

Bump `EXTRACTION_PROMPT_VERSION` or `COMPOSITION_PROMPT_VERSION` in
`packages/decisions/src/prompts.ts` with every prompt edit — recorded baselines are keyed
by it. Prompt edits invalidate the recorded baseline, so a prompt change and a re-baseline
belong together; if a refactor would edit prompt text as a side effect, budget the re-run
or do not make the change.

## Changing the schema

Run both `validate-*` commands, then `pnpm --filter @reintersect/decisions test`. Invariant
input types derive from the schema struct fields
(`DecisionConversationFields`, `DecidedDecisionExtractionFields`) rather than hand-written
shadow interfaces — a shadow interface that silently diverged once produced 95 cascading
typecheck errors in unrelated files instead of one error at the cause. Derive from the
unfiltered struct type: the filtered schema references the invariant function, so deriving
from it is a self-reference.

## Composition fixtures

The composition corpus takes extraction graphs as *input*. Regenerate the fixtures from a
recorded extraction run rather than hand-editing them, so they carry real node ids. The
composition assertions derive entirely from the input graph — numbers from basis evidence,
carriage and attribution from goals and basis evidence — so swapping the inputs re-derives
the ruler and needs no assertion edits.

Options and unreferenced evidence are deliberately **not** required in the prose: options
render as a labelled list after the context sections, and unreferenced evidence "may
appear". Asserting them penalises the model for following the prompt.
