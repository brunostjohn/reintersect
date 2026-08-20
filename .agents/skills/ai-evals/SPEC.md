# AI Evals Specification

## Intent

Provide one approachable Reintersect entry point for AI evaluation, prompt assistance, and the
repo-wide eval CLI. Keep general experimental discipline separate from domain-specific commands,
fixtures, semantics, and failure modes.

The skill is a `workflow-process` skill with a `reference-backed-expert` execution shape and a
validation-loop secondary mechanic. A single inline file was rejected because most tasks need one
domain or task-shape branch, while scripts were rejected because the repository already owns eval
execution and structural validation.

## Scope

In scope:

- corpus, ruler, judge, prompt, model, and pipeline experiment design
- structured extraction and classification
- composition, generation, and notification-summary quality
- tool-call, agent, and system-prompt evaluation
- multi-stage boundaries, oracle intermediates, repair, and retry
- repo eval CLI usage and domain extension
- Decisions-specific commands, artifacts, prompts, schemas, and fixtures

Out of scope:

- ordinary unit, integration, or browser testing with no AI behavior
- deterministic notification delivery mechanics except to separate them from model evaluation
- provider SDK integration unrelated to prompt or eval behavior
- a notification-specific eval corpus or CLI domain until one exists
- sending private fixtures externally without explicit approval

## Users And Trigger Context

Primary users are Reintersect teammates changing AI behavior or evaluating a candidate model,
prompt, schema, tool surface, or pipeline.

Should trigger for requests such as:

- “run the Decisions eval”
- “compare these two extraction prompts”
- “build an eval corpus for reply summaries”
- “should extraction and composition be separate stages?”
- “evaluate this tool-calling agent”
- “test the system prompt against injection and multi-turn conflicts”

Should not trigger for requests such as:

- “fix notification recipient selection”
- “add a Vitest unit test for this pure function”
- “debug Web Push delivery”
- “rewrite this non-AI UI label”

## Runtime Contract

Required first actions:

- inspect the current evaluator, corpus, contracts, and task-specific reference
- identify model-free checks and whether external disclosure approval is required
- write the experiment identity and acceptance criteria before a paid run

Required outputs:

- evidence integrity and configuration identity
- clustered failures and one-variable experiment
- quality, variance, token, cost, latency, and reliability comparison where available
- acceptance, rollback, or inconclusive decision

Non-negotiable constraints:

- no private fixture disclosure without explicit approval
- no score interpretation after failed or incomplete execution
- no comparison across changed metric definitions without qualification
- stage-local and end-to-end evaluation for decomposed pipelines

## Source And Evidence Model

Authoritative sources are the current Reintersect implementation, fixtures, schemas, prompts, and
workspace commands. `SOURCES.md` records the source inventory and adaptation decisions.

Useful improvement evidence includes human-adjudicated failures, production-shaped but sanitized
cases, counterfactual pairs, saved artifact metadata, cost and latency observations, and judge
calibration examples.

Do not store secrets, raw customer conversations, private URLs, or sensitive model traces in the
skill or committed eval results.

## Reference Architecture

- `SKILL.md` contains the universal loop, privacy boundary, routing, and handoff.
- `references/` contains flat general and Decisions-specific lookup leaves.
- `SPEC.md` contains the maintenance contract.
- `SOURCES.md` contains provenance, adopted and rejected patterns, gaps, and change history.
- No scripts or assets are bundled; the repository's eval CLI and skill validator own execution.

## Validation

Lightweight validation:

- run the repo skill structural validator
- verify every routed reference exists
- search for stale `decision-evals` registrations after migration
- run `git diff --check`

Deeper validation:

- walk one general prompt-tuning request and one Decisions command request through the router
- confirm model-backed commands remain clearly separated from model-free commands
- confirm private-fixture approval appears in the universal path

Acceptance gates:

- one discoverable `ai-evals` skill owns general and Decisions eval guidance
- the existing eval CLI commands remain exact and current
- notification delivery guidance routes only model-quality work here
- no notification-specific corpus or command is invented

## Known Limitations

- The eval CLI currently registers only the Decisions domain.
- Shared corpus selection and concurrency environment variables still use Decisions-specific names.
- Notification prompts exist, but no notification-specific model-eval corpus was found at creation.
- LLM judge reliability remains task- and calibration-dependent.

## Maintenance Notes

Update `SKILL.md` when universal workflow, privacy, routing, or handoff behavior changes. Update a
reference when only its task shape or domain changes. Update `SOURCES.md` when evidence, source
selection, adaptation decisions, or known gaps change.
