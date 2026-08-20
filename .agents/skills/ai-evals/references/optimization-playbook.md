# Optimization Playbook

Use this playbook after selecting the task-specific metrics. Optimize the smallest failing boundary,
not “the prompt” as a whole.

## Establish the experiment

1. Reproduce the failure on named fixtures.
2. Verify the expected answer and scorer on those fixtures.
3. Separate infrastructure, decode, grounding, judge, and product-quality failures.
4. Group product failures by a shared observable cause.
5. State a falsifiable hypothesis: “Changing X should improve cluster Y without worsening Z.”
6. Select the smallest diagnostic slice that preserves relevant counterfactual pairs.
7. Write acceptance and rollback criteria before editing.

If the failure disappears under deterministic replay, differs only because the ruler changed, or
has missing calls or usage, fix the measurement system before tuning.

## Optimization ladder

Climb in order. Skip a rung only when evidence shows it cannot address the failure.

| Rung | Try | Why it is cheaper |
| ---: | --- | --- |
| 1 | Deterministic application logic | Removes work the model should never own |
| 2 | Input projection and context selection | Reduces noise, omission pressure, tokens, and privacy exposure |
| 3 | Preserve semantic labels and key names | Keeps the domain signal already encoded in contracts |
| 4 | Schema, output, and tool contracts | Makes invalid states unavailable or mechanically detectable |
| 5 | Remove, shorten, or reorder prompt instructions | Recovers attention before adding tokens |
| 6 | Add one example, contrast, or counterfactual pair | Demonstrates a confused boundary concretely |
| 7 | Change reasoning effort or model | Tests capability after task definition is sound |
| 8 | Decompose stages | Localizes genuinely separable reasoning or contracts |
| 9 | Add bounded repair or retry | Contains residual transient or syntactic failures |

## Prompt-specific rules

- Delete schema restatement. Prompt prose should explain how to choose, not enumerate a closed
  contract again.
- Prefer positive routing: say where ambiguous content belongs. Prohibitions often cause omission.
- Put high-priority task and boundary instructions before secondary style guidance.
- Preserve domain nouns in headings, keys, and examples. Renaming a field can change model behavior
  even when the runtime schema is equivalent.
- Add an example only for a demonstrated confusion cluster. Pair it with the nearest
  counterexample when the decision boundary matters.
- Keep injected or quoted user content visibly separated from trusted instructions.
- Do not add hidden reasoning requirements by default. Evaluate output quality, not the presence of
  a particular private chain of thought.

## Cheapest discriminating experiments

| Question | Experiment |
| --- | --- |
| Is the scorer wrong? | Hand-score failures, then replay or rescore saved outputs |
| Is context noise the cause? | Run the same model and prompt with one projected input change |
| Is a key name causing field confusion? | Rename only that key on a diagnostic slice |
| Is instruction competition the cause? | Remove or move one instruction; keep model and corpus fixed |
| Is capability the cause? | Keep prompt and corpus fixed; change only reasoning or model |
| Is stage one corrupting stage two? | Run the oracle-intermediate experiment |
| Is the failure transient? | Repeat unchanged runs before adding retry |

## Accept or roll back

Accept only when:

- the target cluster improves on the acceptance corpus
- critical and protected slices do not regress
- the change survives repeated runs when nondeterminism matters
- invalid, failure, and judge-integrity counts remain acceptable
- token, cost, and latency changes are understood
- a holdout or newly added regression case supports the same conclusion

Roll back when the hypothesis is falsified, improvement is smaller than ordinary spread, a protected
behavior regresses, or resource cost exceeds the written budget. Record inconclusive experiments so
the next person does not repeat them.
