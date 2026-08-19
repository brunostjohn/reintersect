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

## Shipping baseline

Recorded 2026-08-18 with composition prompt `2026-08-17.8` on
`anthropic/claude-sonnet-5` at medium reasoning. Three runs across 9 fixtures had mean macro
score 95.5% and worst-run macro score 93.5%, with 0 invalid and 0 failed compositions. Across
27 fixture-runs there were 2 critical, 4 minor, and 25 prose failures; 25 of 27 fixture-runs
were critical-free. The run made 28 model calls, including one repair, and OpenRouter reported
$0.695606 total cost. The artifact is
`.claude/experiments/decisions-baseline/v25/composition-sonnet-5-medium.json`.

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
