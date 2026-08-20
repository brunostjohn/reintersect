# Eval Plan Template

Copy this template before a model-backed comparison. Delete fields that genuinely do not apply;
do not silently omit unknown integrity or configuration data.

```markdown
# <experiment name>

## Objective

- User-visible behavior:
- Failure severity:
- Task shape:
- In scope:
- Not covered:

## Privacy and execution

- Input source:
- Contains private or production-derived content:
- External model disclosure approval:
- Model-free checks:
- Ignored artifact path:

## Baseline identity

- Corpus/version/hash and selected cases:
- Prompt/system prompt version:
- Input projection:
- Schema/tools/intermediate contract:
- Candidate model/provider/reasoning/settings:
- Judge prompt/model/settings:
- Metrics and denominators:
- Repair/retry/concurrency/cache:
- Code revision:
- Runs:

## Ruler and corpus checks

- Human-adjudicated cases:
- Typical, edge, adversarial, absence, and counterfactual coverage:
- Deterministic checks:
- Judge calibration:
- Expected model and judge calls:

## Failure clusters

| Cluster | Cases | Severity | Evidence | Plausible causes |
| --- | ---: | --- | --- | --- |
| | | | | |

## Hypothesis and experiment

- Hypothesis:
- Single variable:
- Cheapest discriminating slice:
- Protected behaviors:
- Holdout:

## Acceptance and rollback

- Accept when:
- Reject or roll back when:
- Maximum tokens/cost/latency:
- Maximum invalid/failure/judge-failure counts:

## Results

| Measure | Baseline | Candidate | Spread or uncertainty | Decision |
| --- | ---: | ---: | ---: | --- |
| Primary quality | | | | |
| Protected quality | | | | |
| Invalid/failed/unjudged | | | | |
| Tokens | | | | |
| Provider cost | | | | |
| Latency | | | | |

## Decision

- Accepted, rolled back, or inconclusive:
- Representative regressions and improvements:
- Follow-up:
```
