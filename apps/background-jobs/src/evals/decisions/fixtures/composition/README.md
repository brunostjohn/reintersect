# Decision composition eval corpus

These are frozen, normalized extractions generated from the extraction fixtures in
`../extraction`, used to evaluate the composition model in isolation. Holding the
extraction inputs constant is what makes composition-model comparisons meaningful:
two `compose-corpus` runs differ only in the composition model, prompt, and its
nondeterminism, never in what it was asked to write about.

Provenance: generated 2026-08-13 with `openai/gpt-5.4-nano` at reasoning effort
`medium`, extraction prompt `2026-08-13.15`, from a run scoring 90.7% micro and
95.8% critical with zero invalid fixtures. Mechanically patched the same day for
the `dispositionReason`/`dispositionSources` schema addition (all values
null/empty; content otherwise unchanged, so scores remain comparable). A future
deliberate regeneration should populate real disposition reasons. The insufficient fixture
(`06-search-ranking-no-decision`) is deliberately absent because composition only
runs on decided extractions.

Fixture files keep the semantic member and message identifier slugs they were generated with
(`member-austin`, `message-post`) for hand review, but the fixture reader rewrites every
`memberId`, source `messageId`, ownership and disposition source, and related-member reference to
a deterministic production-shaped cuid2 before the composition model sees the extraction — the
same `deterministicDecisionEvalId(fixtureName, slug)` mapping the extraction corpus uses. Node
ids are real cuid2 from decode normalization and pass through unchanged. The standalone-question
path reads through the same reader, so it sees the mapped extraction too. When it renders the final
document, it also loads the matching source conversation from `../extraction` and applies the same
identifier mapping so provenance resolution follows the production render contract.

## Shipping baseline — superseded by the current baseline below

Recorded 2026-08-18 with composition prompt `2026-08-17.8` on
`anthropic/claude-sonnet-5` at medium reasoning. Three runs across 9 fixtures had mean macro
score 95.5% and worst-run macro score 93.5%, with 0 invalid and 0 failed compositions. Across
27 fixture-runs there were 2 critical, 4 minor, and 25 prose failures; 25 of 27 fixture-runs
were critical-free. The run made 28 model calls, including one repair, and OpenRouter reported
$0.695606 total cost. The artifact is
`.claude/experiments/decisions-baseline/v25/composition-sonnet-5-medium.json`.

## Current baseline — 2026-08-23, mapped identifiers

Recorded 2026-08-23 from `v27-composition-mapped-ids.json` after the fixture reader began mapping
member and message id slugs to production-shaped cuid2 (composition prompt `2026-08-17.8`,
`anthropic/claude-sonnet-5` at medium reasoning, three runs across 9 fixtures). Mean macro score
**94.4%**, worst run 92.2%, best 96.2%, 0 invalid and 0 failed. Across 27 fixture-runs there were
6 critical, 3 minor, and 25 prose failures; 23 of 27 fixture-runs were critical-free. 27 model
calls, no repairs, $0.77 provider-reported cost.

Compared with the matched slug-id control above (95.5% mean, 93.5% worst, 2 critical, $0.70): the
mean moved about one point inside the observed cross-run spread while input cost rose about 11%,
so treat the movement as the corpus becoming honest about production id shapes, not as a model
regression — semantic slugs such as `member-austin` let the model shortcut attribution that opaque
ids make it earn through the members table.

## Corrected ruler — 2026-08-26

Composition ruler `2026-08-26.1` scores required-node references separately from semantic carriage,
binds quantitative claims to each citing text segment and its units, evaluates title support, and
does not require goal-contributor attribution. It removes the two-sentence context floor and adds
summary-density, sentence-case, alternatives-duplication, and minutes-style prose checks.

A zero-model rescore of the 2026-08-24 `compose-review-run.json` artifact used the same nine saved
compositions and current mapped fixtures. The legacy ruler scored 214/225 assertions, 95.11% micro
and 95.70% macro, with 1 critical, 2 minor, and 8 prose failures. Ruler `2026-08-26.1` scored
364/387 assertions, 94.06% micro and 93.73% macro, with 12 critical, 3 minor, and 8 prose failures.
The 1.97-point macro decrease is a ruler change, not model variance; all eleven added critical
failures are locally unsupported or omitted quantitative claims. The assertion sets and
denominators differ, so the scores describe the same outputs under different contracts rather than
a model regression.

## Conservative quantitative ruler — 2026-09-02

Composition ruler `2026-09-02.1` replaces per-number assertions with one fixture-stable critical
assertion for confirmed quantitative contradictions. Exact canonical matches anywhere in the
extraction are supported. A non-unitless claim is contradicted only when its cited evidence has one
compatible but different value. Missing citations, unitless values, and lexical ambiguity are
inconclusive and remain the semantic judge's responsibility. Source quantities do not have to be
repeated in the composition.

A zero-model rescore of `compose-review-run.json` found 80 quantitative claims across the eight
currently scorable saved compositions: 64 supported, 16 conservatively inconclusive, and none
contradicted. One
additional saved composition is stale under the current member-segment validation and was not
scored. On that same scorable subset, the stored ruler had 196/205 passing assertions (95.61%
micro); the current ruler has 249/258 (96.51% micro). The assertion sets and denominators differ, so
this confirms ruler behavior rather than a model-quality change.

Rescore a saved full composition run without model credentials:

```bash
pnpm --dir apps/background-jobs evals decisions rescore-compose \
  <saved-run.json> src/evals/decisions/fixtures/composition
```

Run the corpus with:

```bash
pnpm --dir apps/background-jobs exec infisical run --env=dev -- bun run src/evals/evalCli.ts -- compose-corpus-summary src/evals/decisions/fixtures/composition
```

Set `AI_DECISION_COMPOSITION_MODEL` and `AI_DECISION_COMPOSITION_REASONING` to compare models.
`compose-corpus` prints the
full compositions for prose review; the summary variant prints scores, usage, and
failed assertions only. `validate-compose-corpus` checks the fixtures without model
credentials.

Do not regenerate these files casually: changing them changes what every historical
composition score means. Regenerate deliberately when the extraction contract
changes shape, note the new provenance here, and treat score history across the
boundary as incomparable. Hand-correcting a factual defect in a frozen extraction
(against its source conversation in `../extraction`) is allowed and encouraged; it
does not invalidate comparability the way regeneration does.
