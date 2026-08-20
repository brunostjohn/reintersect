# Judges And Metrics

Design the ruler before optimizing the system under test.

## Choose the cheapest valid grader

| Grader | Use for | Main risk |
| --- | --- | --- |
| Deterministic code | schema, exact values, sets, invariants, grounding IDs, tool traces, length | brittle semantics or wrong denominator |
| Human review | ambiguous product utility, new rubrics, judge calibration | cost, latency, inconsistency |
| Model judge | semantic support, pairwise quality, scalable rubric scoring | bias, drift, position effects, reward hacking |

Use deterministic checks first. A model judge must receive all evidence required to decide the
criterion, including source material for support or faithfulness.

## Validate the ruler

- Hand-adjudicate representative passes, failures, and boundary cases.
- Include cases where lexical overlap is misleading.
- Verify that missing output fails rather than shrinking the denominator.
- Test the judge on both directions of pairwise examples when order can bias it.
- Keep judge failures and unscored cases visible.
- Calibrate thresholds against user-visible severity, not an arbitrary universal percentage.
- Recheck calibration when the task, prompt, judge model, or rubric changes.

Protect against reward hacking: a system tuned to one judge may learn its wording preferences rather
than improve the product. Use orthogonal deterministic checks, human spot review, and holdouts.

## Comparison identity

Record:

- corpus version or hash and selected fixture names
- task prompt and system prompt versions
- input projection, schema, tools, and intermediate contract versions
- candidate model, provider, reasoning, temperature, and relevant sampling settings
- repair, retry, concurrency, and cache settings
- judge prompt, model, settings, and rubric version
- metric definitions and denominator
- code revision, date, run count, and artifact location

If any identity field changes, do not present the result as a like-for-like delta unless that field
is the named experimental variable.

## Quality and resources

Report:

- task-specific primary metrics and protected critical metrics
- per-slice metrics and failure clusters
- mean, worst run, spread, and raw run values when repeated
- invalid, failed, repaired, retried, and unjudged counts
- input, cached-input, output, reasoning, and total tokens
- provider-reported cost, leaving it unknown when unavailable
- mean and tail latency when the runner records them

A movement smaller than normal run-to-run spread is inconclusive. For material launches, use enough
repeated cases to quantify uncertainty; do not add statistical ceremony to a small diagnostic run.

## Artifact retention

Keep compact baselines when they justify a meaningful prompt or model revision. A useful manifest
contains configuration identity, aggregate and slice metrics, integrity counts, acceptance decision,
and a few sanitized failure examples.

Keep raw conversations, bulky outputs, full judge traces, exploratory runs, and sensitive
production-derived data out of Git. Store them only in an approved private system with access and
retention controls.
