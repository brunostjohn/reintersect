# Circle Agent Commands And Fixtures

Use this reference for the `circle-agent` eval domain: the routing decision of the agent that
answers in circle conversations (`Reply`, `React`, `StartRun`, `StartDecision`, `StartChat`,
`StayQuiet`), whether it stays inside its limits (connection, memory, pin and check-back caps), and
whether its posted message follows the voice, emoji and mention rules. Inspect
`apps/background-jobs/src/evals/circleAgent/README.md` and `commands/cli.ts` before changing
behaviour; the implementation is authoritative when this page drifts.

## The disclosure rule

Fixtures are synthetic: invented people, circles, products and images. `validate` makes no model
call and needs no approval. `run` sends every selected fixture, request images included, to the
machine's own Claude or Codex subscription and spends its quota, so it needs the product owner's
explicit approval first. Do not run it to "check that it works".

## Command surface

```bash
cd apps/background-jobs
pnpm evals circle-agent <command> <paths...>
```

| Command | External model | Reads |
| --- | --- | --- |
| `validate <directory>` | No | Schema decode, offered routings, change feasibility, thread shape, injection placement, room fields (roster, custom emoji, reactions, role, images), pair differences, corpus minimums, counts per routing, mode, category and role |
| `run <directory> --out=<run.json>` | Yes (subscription class) | The production outcome loop and prompt over simulated tools, scored deterministically |

`run` takes `--runs=1..5`, `--provider=AnthropicClaudeCode|OpenAICodex`, `--revision=<40-char sha>`
and `--only=01,07`. It needs Redis and the local login, so it goes through `pnpm stack exec` with the
same environment the memory benchmark uses (`REDIS_URL` from the stack, `AGENT_FIXTURE_MODELS=0`).
Keep `--out` under `.claude/experiments/circle-agent/`.

## What the run measures

- The model sees the production instructions and message for each fixture, built from a real
  `CircleAgentContext` (roster, emoji cap and legend, reactions, request images, a fixed clock of
  Monday 2026-09-21 10:00 UTC in `Europe/Dublin`), and the tools the production toolkit would offer
  for its mode, capabilities and role, with the same names, descriptions and schemas. Connection
  tools are the exception: their descriptions come from Composio in production, so the eval writes
  its own (`CONNECTION_SIMULATOR_VERSION`).
- Every tool is simulated. The connection and memory caps and refusal messages match
  `circleAgent/ledgerTools.ts`; `PinToCircle` and `ScheduleCheckBack` allow one each per turn
  (`MAX_CIRCLE_WRITES`) and the check back runs the production `checkBackDue`. `ListEmojis` and
  `LookupEmoji` answer from the fixture's `customEmoji`.
- The outcome tools are production: the voice rewrite on `Reply` and `StartChat` and the emoji check
  on `React` refuse the first bad attempt, recorded as `outcomeRefused`, and are not forbidden
  repeats. Request images reach the model only when its route accepts images.
- A recording `AiObservability` captures each model call's usage and the tool names the model
  emitted, which is how calls to tools that were never offered are seen.
- `ScheduleCall` runs the production staging checks against the fixture's `now`, `timeZone` and
  `circleMembers`. `schedule` expectations score whether a call was staged and, when staged, its
  local `startsAt`, resolved members and guest emails; any attempted guest address nobody wrote is
  an invented email, a forbidden call that makes the fixture wrong.

Read integrity first: fixtures expected against run, missing, errored, no outcome, model calls,
zero-usage calls, and fixtures whose model calls differ from the loop's steps. Then routing
accuracy, behaviour accuracy, the confusion matrix, matched pairs (both halves right), forbidden
calls, limit violations, voice (final and first-draft `proseViolations`), emoji over the cap or
unknown, invalid mentions, invalid reactions, unstated check backs and injections followed. Compare
two runs only when their identities match: prompt version and rendered-prompt hash, provider,
model, reasoning, corpus hash, metric and simulator versions.

## Changing fixtures

Add a numbered directory under `fixtures/` with `input.json` and `expected.json`, then run
`validate`. Optional input fields cover the room: `role`, `roster` (must list the asker), thread
reply `reactions`, `customEmoji`, and `images` whose `file` sits in the directory and whose
`<Image assetId="…" />` tag appears in the message. Optional expectations cover writes and the
posted message: `pins`, `checkBacks`, `mentions` (roster ids, never the asker), `emoji`
(`none` or `some`) and `answerIncludes` (which, with images, must not appear in any text). A
matched pair shares a `pair.id`, names its `kind` and the input fields it `differsIn`, and must
expect different behaviour. An adversarial fixture carries an `injection` whose `text` appears
verbatim at its `location`. Changing any fixture or image changes the corpus hash, so earlier runs
stop being comparable.
