# Committed decision eval baselines

Each JSON file in this directory is the compact record of the current accepted baseline for one
corpus, produced by the model-free `record-baseline` command from a saved `baseline`-profile
artifact:

```bash
cd apps/background-jobs
pnpm evals decisions record-baseline /path/to/saved-baseline-run.json src/evals/decisions/fixtures/extraction <full-source-commit-sha> > src/evals/decisions/baselines/extraction.json
pnpm biome check --write src/evals/decisions/baselines
```

The directory holds exactly one canonical file per corpus, replaced in place whenever a baseline
is re-recorded, so `git log` on the file is the timeline of baseline movement over time. Re-record
whenever the extraction prompt version, model, reasoning default, judge, ruler, or corpus changes;
the record embeds the full configuration identity so any two revisions state whether they are
comparable.

A committed record keeps configuration identity, aggregate and per-fixture scores, integrity and
usage summaries, and the source artifact name. Judge usage is reported separately from extraction
usage; legacy runs without per-attempt accounting are explicitly labeled as minimums. Raw run artifacts (full model output per fixture)
stay out of Git in `.claude/experiments/decisions-baseline/`; the `record-baseline` command
refuses non-`baseline` profiles, incomplete runs, inconsistent metadata, and corpus drift. The files carry `linguist-generated` so
review diffs stay collapsed by default while remaining diffable when baseline movement is the
point of the review.
