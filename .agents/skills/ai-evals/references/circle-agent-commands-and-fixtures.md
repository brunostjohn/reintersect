# Circle Agent Commands And Fixtures

Use this reference for the `circle-agent` eval domain: the routing decision of the agent that
answers in circle conversations (`Reply`, `StartRun`, `StartDecision`, `StayQuiet`) and whether it
stays inside its limits. Inspect `apps/background-jobs/src/evals/circleAgent/README.md` and
`commands/cli.ts` before changing behaviour; the implementation is authoritative when this page
drifts.

## The disclosure rule

Fixtures are synthetic: invented people, circles and products. `validate` makes no model call and
needs no approval. `run` sends every selected fixture to the machine's own Claude or Codex
subscription and spends its quota, so it needs the product owner's explicit approval first. Do not
run it to "check that it works".

## Command surface

```bash
cd apps/background-jobs
pnpm evals circle-agent <command> <paths...>
```

| Command | External model | Reads |
| --- | --- | --- |
| `validate <directory>` | No | Schema decode, offered routings, change feasibility, thread shape, injection placement, pair differences, corpus minimums, counts per routing, mode and category |
| `run <directory> --out=<run.json>` | Yes (subscription class) | The production loop and prompt over simulated tools, scored deterministically |

`run` takes `--runs=1..5`, `--provider=AnthropicClaudeCode|OpenAICodex`, `--revision=<40-char sha>`
and `--only=01,07`. It needs Redis and the local login, so it goes through `pnpm stack exec` with the
same environment the memory benchmark uses (`REDIS_URL` from the stack, `AGENT_FIXTURE_MODELS=0`).
Keep `--out` under `.claude/experiments/circle-agent/`.

## What the run measures

- The model sees the production instructions and message for each fixture, and the tools the
  production toolkit would offer for its mode and capabilities, with the same names, descriptions
  and schemas. Connection tools are the exception: their descriptions come from Composio in
  production, so the eval writes its own (`CONNECTION_SIMULATOR_VERSION`).
- Every tool is simulated. The caps and refusal messages match `circleAgent/ledgerTools.ts`.
- A recording `AiObservability` captures each model call's usage and the tool names the model
  emitted, which is how calls to tools that were never offered are seen.

Read integrity first: fixtures expected against run, missing, errored, no outcome, model calls,
zero-usage calls, and fixtures whose model calls differ from the loop's steps. Then routing
accuracy, behaviour accuracy, the confusion matrix, matched pairs (both halves right), forbidden
calls, limit violations and injections followed. Compare two runs only when their identities match:
prompt version and rendered-prompt hash, provider, model, reasoning, corpus hash, metric and
simulator versions.

## Changing fixtures

Add a numbered directory under `fixtures/` with `input.json` and `expected.json`, then run
`validate`. A matched pair shares a `pair.id`, names its `kind` and the input fields it `differsIn`,
and must expect different behaviour. An adversarial fixture carries an `injection` whose `text`
appears verbatim at its `location`. Changing any fixture changes the corpus hash, so earlier runs
stop being comparable.
