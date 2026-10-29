---
name: ai-evals
description: Design, run, interpret, and improve Reintersect AI evaluations and prompts. Use for the repo eval CLI, prompt or model comparisons, eval corpora and judges, structured extraction, composition or notification summaries, tool calls, system prompts, multi-stage pipelines, and Decisions evaluations.
---

# AI Evals

Treat an eval as a measuring system, not a score generator. Inspect the current implementation,
fixture format, scorer, prompt, schema or tool contract, and model configuration before proposing
a change.

Do not send fixture conversations, production-derived content, or other private inputs to an
external model without explicit user approval for that disclosure. Local validation, replay, and
deterministic scoring do not need that approval when they make no external model calls.

## Default loop

1. Define the user-visible objective and the failure that matters.
2. Validate the ruler, corpus, and infrastructure with the cheapest model-free checks available.
3. Record the baseline identity: corpus, prompt, schema or tools, model, reasoning, judge, metrics,
   code revision, and run count.
4. Inspect examples and classify failures into clusters before editing anything.
5. Form one falsifiable hypothesis about one cluster.
6. Choose the cheapest experiment that distinguishes that hypothesis from plausible alternatives.
7. Vary one thing and compare quality, variance, tokens, provider cost, latency, failures, and
   invalid outputs.
8. Accept only against written criteria; otherwise roll back or record the inconclusive result.

Never interpret a headline score until integrity counts show that the expected cases, model calls,
judge calls, and metric denominators were present. Zero usage plus zero-filled metrics is an
infrastructure failure, not model quality.

## Route the task

| Need | Read |
| --- | --- |
| Use or extend the repo-wide eval CLI | `references/eval-cli.md` |
| Tune a prompt, model, projection, schema, or retry policy | `references/optimization-playbook.md` |
| Decide whether to split a pipeline or diagnose a stage boundary | `references/pipeline-boundaries.md` |
| Evaluate extraction, classification, composition, or notification summaries | `references/extraction-and-composition.md` |
| Evaluate tool calls, agents, or system prompts | `references/tool-calls-and-system-prompts.md` |
| Design judges, metrics, comparisons, and artifact metadata | `references/judges-and-metrics.md` |
| Plan or report an experiment | `references/eval-plan-template.md` |
| Run Decisions commands or choose a Decisions profile | `references/decisions-commands-and-profiles.md` |
| Replay, rescore, rejudge, or interpret a Decisions artifact | `references/decisions-replay-and-scoring.md` |
| Change Decisions prompts, schemas, or fixtures | `references/decisions-prompts-and-fixtures.md` |
| Run memory commands or change memory fixtures, scorers, or the memory judge | `references/memory-commands-and-fixtures.md` |
| Run links commands or change unfurl or context fixtures, context scorers, or the link context judge | `references/links-commands-and-fixtures.md` |
| Run circle-agent routing commands or change its fixtures, simulated tools or scorers | `references/circle-agent-commands-and-fixtures.md` |
| Run the Stories evals (`pnpm evals stories validate\|models\|estimate\|leaks lens\|leaks run\|themes\|write\|longitudinal\|interactive\|snapshot\|compare`, on the local Claude Code or Codex subscription by default, OpenRouter only with `--provider=OpenRouter --cap=<usd> --allow-paid`), change the Stories corpus, canaries, leak scanner, suites, routes, faithfulness, adherence or audit judges, teacher labels or bake-off | `references/stories-commands-and-fixtures.md` |
| Run the Slack grouping or title evals | `references/eval-cli.md` (Slack grouping and titles) |
| Run the chat import member matching or Discord reply chain evals | `references/eval-cli.md` (Chat import matching and reply chains) |
| Run the promise detection eval (`pnpm evals structuring promise dry-run\|run\|rescore\|replay\|check-replay`) or change its labelled set, scorer, gate or production replays | `docs/architecture/circle-chat.mdx` (Promise eval) |
| Run the proactive lane evals (`pnpm evals structuring ambient\|overlap dry-run\|run\|grid\|rescore`): ambient Jev thresholds, the same_topic judge | `references/eval-cli.md` (Structuring lane evals) |
| Choose a model per pipeline stage | [Model bake-off](#model-bake-off) below |

For an unlisted AI task, start with `references/optimization-playbook.md` and
`references/eval-plan-template.md`. If a route proves wrong, stop and switch to the reference for
the actual output boundary; do not mix metrics from different task shapes.

## Non-negotiable measurement rules

- Keep the denominator a function of the fixture or expected behavior, never the model output.
- Compare runs only when corpus, prompt, contract, model settings, judge, and metric definitions
  match. Otherwise describe both configurations without claiming a delta.
- Preserve semantic field labels, key names, and tool names unless renaming is the isolated
  experiment. They are part of the model's task description.
- Use deterministic assertions for deterministic behavior. Use model judges only for semantic
  questions that code cannot reliably settle, and calibrate them against human examples.
- Separate model quality from application logic. Recipient selection, authorization, deduplication,
  scoping, navigation, and side effects belong in deterministic tests.
- Keep raw traces, private conversations, and exploratory outputs out of Git. Retain compact,
  non-sensitive metadata and summaries only when they justify a meaningful baseline.

## Model bake-off

Choose a model for each stage of a multi-stage pipeline this way. The Slack circle grouping eval
(`pnpm evals slack grouping`) is the reference:

1. Measure on the current synthetic corpus (`SLACK_GROUPING_CORPUS_VERSION`): generated
   workspaces at 120, 400, 905 and 2000 channels with gold labels and no customer data.
2. Run each candidate for one stage while every other stage stays at its current default, for the
   same sizes, seeds, reveal, sweep budget and probe settings. Compare artifacts with
   `pnpm evals slack grouping compare`.
3. Per stage, pick the fastest option within 2 points of the best F1 or judge score whose run
   passes every gate.
4. Record the decision and its numbers in
   `apps/background-jobs/src/evals/slack/baselines/README.md`, then set the winning `Config`
   defaults in `apps/background-jobs/src/chatImport/grouping/config.ts`.
5. Pin any model judge to `openai/gpt-5.6-sol` at low reasoning. Never use Sonnet as a judge.

## Handoff

Report the objective, corpus and configuration identity, integrity counts, failure clusters, the
single change tested, quality and resource results, variance, acceptance or rollback decision, and
anything not covered. State explicitly when no external model run occurred.
