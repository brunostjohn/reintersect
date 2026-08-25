# Decisions Prompts, Schemas, And Fixtures

Use this reference when changing Decisions model-facing text, output contracts, or corpus
expectations.

## Prompt lessons from observed failures

### Prompt lines consume attention

Two added lines that collapsed a considerations rule once moved recall from 0.85 to 0.60. Before
adding prose, ask whether the schema already makes the invalid result unemittable. A closed literal
union does not need its values repeated in the prompt. Explain how to choose among values instead.

### Check the ruler before the model

A fixture once required `cutover` while the model produced `hard cut over`, even though a nearby
fixture already accepted `dual-write` and `dual write`. The content was correct; the lexical ruler
was not.

A composition scorer once filtered out omitted items, so missing content shrank the denominator
and the scorer reported 0.9878. Every required assertion must derive from the input graph or fixture,
not the composition's output.

### Do not compare changed definitions

A composition macro score moved from 0.9878 to 0.7192 after 72 attribution assertions were added.
That was a new ruler, not evidence of a regression. Corpus size, assertion set, and field semantics
must match before reporting a delta. Conservative gold disagreements also require adjudication.

### Redirect instead of prohibit

Negative rules have caused under-emission:

- “NOT where it was proposed” risked empty `dispositionSources` and invariant failures.
- “never restate a goal” produced a 38 percent goal omission rate.

Positive routing such as “say what the goal makes possible” improved goal carriage from 8/13 to
11/13. State where content belongs. Reserve prohibitions for content that must never appear.

## Changing a prompt

Bump `EXTRACTION_PROMPT_VERSION` or `COMPOSITION_PROMPT_VERSION` in
`packages/decisions/src/prompts.ts` with every prompt edit. A prompt edit invalidates the recorded
baseline, so the change and re-baseline belong together. If a refactor would change prompt text as
a side effect, budget the evaluation or avoid that edit.

Use this sequence:

1. validate both corpora
2. replay saved outputs when deterministic logic is affected
3. use `smoke` for the named failure cluster
4. inspect protected counterfactual pairs and exact failures
5. run `candidate` for acceptance
6. run `baseline` only for the final prompt or model revision

Follow the general privacy approval and one-variable experiment rules for every model-backed step.

## Changing the schema

Run:

```bash
pnpm evals decisions validate-corpus src/evals/decisions/fixtures/extraction
pnpm evals decisions validate-compose-corpus src/evals/decisions/fixtures/composition
pnpm --filter @reintersect/decisions test
```

Invariant input types derive from schema struct fields such as `DecisionConversationFields` and
`DecidedDecisionExtractionFields`, not handwritten shadow interfaces. A diverged shadow interface
once caused 95 cascading type errors away from the source. Derive from the unfiltered struct: the
filtered schema references the invariant and would create self-reference.

Schema validity does not replace semantic evaluation. Re-run model-backed acceptance when the
model-facing contract or key names change.

## Composition fixtures

The composition corpus takes extraction graphs as input. Regenerate fixtures from a recorded
extraction run instead of hand-editing them so real node IDs and model-shaped edges are preserved.
Member and message id slugs in the files are mapped to production-shaped cuid2 by the fixture
reader before the composition model sees them, exactly like the extraction corpus; node ids pass
through unchanged.

Composition assertions derive from the input graph:

- numbers from basis evidence
- carriage and attribution from goals and basis evidence
- required content from graph semantics

Swapping inputs must re-derive the ruler without manual assertion edits.

Options and unreferenced evidence are deliberately not required in prose. Options render as a
labelled list after context sections, and unreferenced evidence “may appear.” Requiring them would
penalize the model for following the composition contract.

## Fixture changes

- Author extraction fixtures with readable semantic id slugs and production topology: reply depth
  never exceeds two, and a subreply's parent is its thread's top-level reply. The fixture reader
  rejects deeper chains and deterministically rewrites every identifier to a production-shaped
  cuid2 before the model sees it, so never rely on slug text carrying meaning to the model, and
  use `deterministicDecisionEvalId(fixtureName, slug)` to recover a mapped id when debugging.
- Preserve counterfactual pairs when selecting or renumbering cases.
- Add a fixture for a demonstrated failure cluster, including the closest non-failure.
- Keep expected counts and graph requirements explicit; do not weaken them to make a candidate pass.
- Validate source grounding and privacy before committing fixture content.
- When corpus, gold, or metric definitions change, record a new baseline identity instead of
  presenting the score as comparable to an older artifact.
