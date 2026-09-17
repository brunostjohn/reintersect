# Committed memory eval baselines

`extraction.json` is the compact record of the accepted baseline for the memory extraction corpus,
produced by the model-backed `record-baseline` command (three graded runs on the production
OpenRouter configuration, judge pinned):

```bash
cd apps/background-jobs
AI_MEMORY_JUDGE_MODEL=anthropic/claude-sonnet-5 AI_MEMORY_JUDGE_REASONING=low \
  infisical run --env=dev -- pnpm evals memory record-baseline src/evals/memory/fixtures/extraction <full-source-commit-sha> \
  > src/evals/memory/baselines/extraction.json
```

The directory holds one canonical file per corpus, replaced in place whenever the baseline is
re-recorded, so `git log` on the file is the timeline of baseline movement. Re-record whenever the
extraction prompt version, the model or reasoning default, the judge, the scorers, or the corpus
changes; the record embeds the configuration identity (code revision, corpus hash, prompt versions,
model, route, provider, reasoning, judge, metric version, concurrency) so any two revisions state
whether they are comparable.

A record keeps identity, aggregate and per-fixture scores, per-run summaries, and integrity and
usage counts. Raw run artifacts stay out of Git under `.claude/experiments/`. The command refuses a
run with a failed fixture, a judge failure, a fallback to another route, or a usage-limit halt.
The file carries `linguist-generated` so review diffs stay collapsed by default while remaining
diffable when baseline movement is the point of the review.

The atomic memory change invalidated the record that is in the file today: the gold was atomised,
three scorers were added, and `MEMORY_JUDGE_PROMPT_VERSION` moved, so the corpus hash, the scorer
set and the judge all differ from the current system. The file is kept as the record of the
pre-atomic system and is re-recorded once at the end of the campaign; until then no new run is
comparable with it.
