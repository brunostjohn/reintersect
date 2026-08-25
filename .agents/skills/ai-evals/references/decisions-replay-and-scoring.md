# Decisions Replay And Scoring

Use this reference to reuse a saved Decisions artifact or interpret extraction and graph results.

## Zero-model replay

```bash
pnpm evals decisions replay /path/to/saved-run.json src/evals/decisions/fixtures/extraction
```

Replay selects a successful repair wire when repair completed, otherwise the initial wire. It
decodes and normalizes that wire with current Decisions schemas and grounding rules, then recomputes
deterministic assertions from current fixture expectations.

Replay:

- preserves failed or missing outputs
- keeps the assertion denominator tied to current expectations
- reports current invalid decodes without semantic repair
- records source metadata, current prompt version and fixtures, and version or fixture mismatches

It measures current decoder, grounding, normalization, and deterministic-ruler behavior against
saved model outputs. It does not measure current model behavior, current prompt quality, variance,
or semantic graph correctness. Do not compare its score with a fresh run as though both were new
model results.

Replay normalizes new IDs. Do not combine a replay artifact with stored judge matches unless every
predicted ID resolves.

## Zero-model graph rescoring

```bash
pnpm evals decisions rescore-graph /path/to/saved-run.json /path/to/saved-rejudge.json src/evals/decisions/fixtures/extraction
```

Rescoring loads normalized predictions from the saved run, stored judge matches from the rejudge
artifact, and current gold graphs. It validates every stored gold key and predicted ID before
recomputing `scoreDecisionGraph` and aggregates.

Unknown keys, changed IDs, missing matches, and unresolved references are reported as stale. They
must never be silently discarded or sent to the judge as a fallback.

Rescoring measures scoring-code changes against previously judged alignments. It does not establish
that those semantic alignments remain correct. Use `rejudge` when the judge prompt or model changes;
that command is model-backed and requires disclosure approval.

## Reading a run

- `decisionAccuracy` is end-to-end over the protected denominator: every expected gold fixture,
  with false insufficients, invalid or missing outputs, extraction failures, and judge failures
  counted as unscored failures that can only lower it. `judgedDecisionAccuracy` and the `mean*`
  graph metrics are conditional on the successfully judged subset; never promote a model or prompt
  on conditional metrics alone. The summary reports the failure taxonomy
  (`falseInsufficients`, `invalidOutputs`, `extractionFailures`, `missingResults`,
  `judgeFailures`) next to `expectedFixtures` and `scoredFixtures` — read it first.
- Read assertion pass rate and graph results together. A fixture can satisfy deterministic
  assertions while its graph degrades.
- Treat spread as the noise band. A movement smaller than ordinary cross-run spread is not a
  result.
- Gold is required baseline coverage, not a ceiling. Missing gold nodes are coverage failures;
  additional grounded nodes are enrichment candidates that need adjudication.
- Use recall for baseline completeness. Precision and F1 describe exact gold agreement and can fall
  when valid enrichment is added.
- Additional contributors are enrichment when they authored cited messages; keep them visible
  without automatically failing them.
- Critical integrity means the governing decision is wrong. Keep coverage, enrichment, and
  informational source differences separate.
- Action assertions score the correct owner and work, not due-text phrasing.

## Integrity before scores

Inspect:

- selected, completed, failed, and invalid fixtures
- repairs and selected wire
- expected, completed, failed, and unscored judge calls
- assertion denominator and current fixture expectations
- extraction and judge prompt versions
- models, reasoning, tokens, provider cost, and elapsed time
- stale graph references and unresolved IDs

Zero-filled results with zero usage are infrastructure evidence. Exclude them from quality
comparisons.

## Rate limiting

HTTP 429s have produced catastrophic-looking scores caused by missing calls. Two useful signals are:

- elapsed time rises while token usage falls
- stderr progress can omit the HTTP failure while the result JSON records it

Retry behavior lives in `apps/background-jobs/src/decisions/model.ts` as
`DECISION_MODEL_RETRY`: bounded exponential backoff with jitter, a capped delay and total budget,
and a transient-error matcher. Judge calls additionally retry up to twice on malformed model
output and invalid graph-match references (`JUDGE_OUTPUT_RETRY` in `graph/judge.ts`), because a
fresh sample usually fixes both; a fixture that still fails is recorded per run in the artifact's
`failedJudgeFixtures` with its error. Concurrency defaults to eight; twelve has exceeded the
observed OpenRouter limit.

When a run collapses, inspect failures, call counts, and elapsed-versus-token behavior before
changing the prompt. Never retry private fixtures through another route without renewed user
approval when the prior approval does not cover it.
