# Eval CLI

Use the background-jobs eval CLI as the repository-wide execution surface. Inspect these sources
before changing its behavior:

- `apps/background-jobs/src/evals/evalCli.ts` for domain registration and dispatch
- `apps/background-jobs/src/evals/corpus.ts` for shared fixture loading
- the selected domain's command module for exact command behavior
- `apps/background-jobs/package.json` for the owning `evals` script

## Invocation

Commands below assume:

```bash
cd apps/background-jobs
pnpm evals [domain] <command> <paths...>
```

Use the explicit domain prefix in documentation and repeatable workflows. The CLI currently finds
an unprefixed command across all registered domains, but rejects it once multiple domains define
that command.

Eight domains are registered: `calls` (call summaries: `validate <directory>` and
`summarize <directory>`; the live minute pass: `live-validate <directory>` checks the
`evals/calls/liveFixtures` windows without a model, and `live <directory> [--runs=<1..10>]
[--model=<id>] [--out=<report.json>]` sends each window through `buildCallMinutePrompt` to
`generateObject` with `CallMinuteOutput` at minimal reasoning, three runs of
`openai/gpt-5.6-luna` by default, grounds the items like production, scores notes, actions, asks,
agreements, owners and agenda coverage by kind, handle and keyword, prints a table, writes the
report to `../../.claude/experiments/calls-live/` unless `--out` names a file, and exits non-zero
when notes and owned actions miss 0.9 recall or precision, owner accuracy misses 0.9, any
`noNotes` window gets a note or any call fails; `echo-replay <callId> [--topics=<a|b>]
[--out=<report.json>]` is model free and replays a stored call's transcript through the live Echo
gate against a stack, one 30 second window per final segment with the 30 second throttle, kept and
relationship echoes off, and lists every echo it would show; run it as
`pnpm stack exec -- pnpm --filter @reintersect/background-jobs evals:echo-replay <callId>` on a
stack restored from a production snapshot, and keep its report under `.claude/experiments/`), `call-debrief` (the member-only call debrief: `validate <directory>`
checks fixture refs, the deterministic carried ledger and the leakage canaries without a model;
`run <directory> [--runs=n]` drafts every fixture under each consistency variant, scores cites,
consistency lines while the checks are off, expected annotations, the carried ledger and whether
the guest recap stayed unchanged, and grades each line as an observation or a judgment with
`AI_CALL_DEBRIEF_JUDGE_MODEL`), `decisions`, `memory` (see `memory-commands-and-fixtures.md`),
`documents` (file summary model bake-off; see `apps/background-jobs/src/evals/documents/README.md`),
`links` (see `links-commands-and-fixtures.md`), `slack` (the Slack import circle proposal:
`validate <fixtures dir>` checks the fixtures and reports their input integrity without a model,
`run <fixtures dir> [--runs=n]` calls the proposal model, `score <run.json> <fixtures dir>` rescores
a run) and `circle-agent` (routing of the agent that answers in circle conversations; see
`circle-agent-commands-and-fixtures.md`). Because they share command names such as `validate`,
`run`, `extract`, `replay` and `record-baseline`, always prefix the domain
(`pnpm evals calls validate …`, `pnpm evals call-debrief validate …`,
`pnpm evals decisions validate …`, `pnpm evals memory validate …`,
`pnpm evals documents validate …`, `pnpm evals links validate …`, `pnpm evals slack validate …`,
`pnpm evals circle-agent validate …`); an unprefixed collision fails.
Do not claim a notification or other domain exists until its registry entry, commands, fixtures,
and tests exist.

## Before any run

1. Run the domain's fixture and schema validation commands.
2. Identify whether the command is model-free or model-backed from its command module.
3. For a model-backed run, record provider, model, reasoning, prompt and judge versions, corpus,
   run count, expected calls, concurrency, and estimated cost.
4. Obtain explicit approval before private fixture content leaves the machine.
5. Write the artifact to an ignored location.

## Interpret command classes

| Class | Typical use | External model |
| --- | --- | --- |
| validate | fixture or schema decode | No |
| replay | current deterministic logic against saved outputs | No |
| rescore | current scoring logic against saved alignments | No |
| render | deterministic downstream representation when implemented that way | Check domain |
| run, corpus, profile | current model behavior | Yes |
| rejudge | current semantic judge behavior | Yes |

The domain implementation is authoritative when a command does not fit this table.

## Handler classes

`evalCli.ts` dispatches a command through three resolvers in order, and a command that matches in
more than one domain is rejected:

| Class | Layers provided | Use for |
| --- | --- | --- |
| `withoutModel` | `BunFileSystem`, `BunPath`, `FetchHttpClient` | Decoding, replaying, rescoring, ranking, and any public HTTP read such as a price catalog |
| `withModel` | the base plus `OpenRouterLive` and `AiObservabilityDisabled`, scoped | Anything that calls a model on the Reintersect key |
| `withSubscription` | the with-model layers plus `EvalSubscriptionLive` (Redis, the Redis key-value store, `FetchHttpClient` and `LocalUserModelCredentialsLive`), scoped | Anything that reads the machine's own `claude` or `codex` login, whether or not it calls a model |

`FetchHttpClient` sits in the base layers, so a model-free command may make an HTTP request. A
`withSubscription` command needs `REDIS_URL`, so it runs through `pnpm stack exec`. A domain that
has no subscription commands returns `Option.none()` from that resolver.

Flags are parsed with `parseEvalFlags` from `#evals/flags`, which splits `--key=value` tokens from
positionals; `--out=` and `--catalog=` are read that way. `--only` is the exception: `evalCli.ts`
strips it before dispatch and writes `DECISION_EVAL_ONLY`, which the shared corpus reader consumes.

## Add a domain

1. Give the domain a focused directory under `apps/background-jobs/src/evals/`.
2. Define a static command adapter with:
   - a domain name and usage string
   - a model-free command resolver
   - a model-backed command resolver
   - a subscription command resolver, or `Option.none()` when the domain has none
3. Register it in the `domains` array in `evalCli.ts`.
4. Keep fixture decoding, metrics, and output types owned by the domain.
5. Reuse truly generic corpus, usage, retry, and artifact helpers; do not import another domain's
   semantics.
6. Add parser and dispatch tests for valid commands, missing arguments, collisions, and model
   boundaries.
7. Add a routed domain reference here only after the command surface exists.

Prefer static, searchable registration. A new domain should not require generated dispatch or
dynamic module discovery.

## Current genericization gaps

- `DECISION_EVAL_ONLY` and `DECISION_EVAL_CONCURRENCY` are read by shared corpus helpers.
- `--only` is translated to the Decisions-specific selector before domain dispatch.
- The live model layer is currently `OpenRouterLive` for all model-backed matches, including the
  subscription class, where it is the judge's and the fallback route's client.

Treat these as refactoring constraints for a second domain. Do not teach new domains to copy the
Decisions names, and do not rename them as part of an unrelated prompt experiment.

## Artifact and exit integrity

An exit code is insufficient evidence of a valid model run. Before scoring, confirm:

- selected and completed fixture counts
- failed and invalid outputs
- repair and retry counts
- expected and completed judge calls
- non-zero usage for completed model calls
- model, prompt, judge, schema or tool, corpus, metric, and code identities

Keep bulky run JSON, transcripts, and judge traces ignored or in approved experiment storage.
Commit only curated, non-sensitive summaries or manifests for meaningful baselines.
