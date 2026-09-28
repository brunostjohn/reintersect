# Committed Slack circle proposal baselines

No baseline is recorded yet. The directory holds one compact record per corpus once a model-backed
run is accepted, replaced in place when it is re-recorded so `git log` on the file is the timeline
of baseline movement.

```bash
cd apps/background-jobs
pnpm evals slack validate src/evals/slack/fixtures
infisical run --env=dev -- pnpm evals slack run src/evals/slack/fixtures --runs=3
pnpm evals slack score .claude/experiments/slack-proposal/run-<ms>.json src/evals/slack/fixtures
```

`validate` is model free: it decodes the synthetic fixtures, rejects duplicate channel ids and
fixtures without proposal candidates, and reports each fixture's input integrity (candidates,
overflow, deterministic skips, generic and topical social channels). There is no deterministic
baseline proposal: when the model fails, the import's proposal track fails and the admin retries.
`run` calls `proposeCircles`, the same model call the `slack-import-propose-circles` job makes, and
writes the raw run artifact under the ignored `.claude/experiments/slack-proposal/` directory. A
model failure is recorded under `failures` instead of aborting the run. `score` re-normalizes each
stored proposal with `normalizeProposal` and reports integrity counts (expected, completed, model,
empty and failed results, raw unknown and duplicate channel ids) before the checks. The social
checks require every generic social channel (random, watercooler, off-topic and the like) to share
one circle, keep topical social channels (cats, music, ...) out of that circle, and never skip a
social channel. The fold checks require every `incident-*`, `inc-*` and `launch-*` channel to fold
(archived ones included, never skipped) into an engineering-like circle (a name containing
engineering, eng, platform or infra) or General, and every `proj-*` channel with at least 25 members
to stay a circle. A channel that is still live (not archived, newest message within seven days of
the fixture's newest message) must not fold, in the raw model output or after normalization, and
the incident fold check skips live channels. `incident-heavy` and `project-heavy` exercise them.

Re-record whenever `CIRCLE_PROPOSAL_PROMPT_VERSION`, the proposal model or reasoning default, the
normalizer, the scorer, or the fixtures change. Keep raw run artifacts out of Git.

## Titles

The same domain checks the Slack import title prompt (`SLACK_IMPORT_TITLE_PROMPT_VERSION`) against
the synthetic fixtures in `src/evals/slack/title-fixtures`:

```bash
cd apps/background-jobs
pnpm evals slack titles-validate src/evals/slack/title-fixtures
infisical run --env=dev -- pnpm evals slack titles-run src/evals/slack/title-fixtures --runs=3
pnpm evals slack titles-score .claude/experiments/slack-title/run-<ms>.json src/evals/slack/title-fixtures
```

`titles-validate` is model free: every voice sample must already be bounded the way the worker
bounds it, and every `referenceTitle` must pass `titleViolations`. The checks are deterministic, so
they measure rule compliance, not how well a title matches the author's voice; judge that by reading
the candidates next to the references. No title baseline is recorded yet.
