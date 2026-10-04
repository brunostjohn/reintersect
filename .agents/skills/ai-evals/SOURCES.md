# AI Evals Sources

## Source inventory

### Authoritative local sources

| Source | Contribution |
| --- | --- |
| `apps/background-jobs/src/evals/evalCli.ts` | Domain registry, dispatch grammar, model and model-free boundaries |
| `apps/background-jobs/src/evals/corpus.ts` | Shared fixture loading plus current selector and concurrency limitations |
| `apps/background-jobs/src/evals/decisions/commands/cli.ts` | Exact Decisions command surface |
| `apps/background-jobs/src/evals/decisions/runs/profiles.ts` | Decisions profile behavior and cost shape |
| `apps/background-jobs/src/decisions/model.ts` | Decisions model timeouts, transient-failure classification, and bounded retry |
| `apps/background-jobs/src/evals/decisions/fixtures/` | Current corpus semantics, counterfactuals, and recorded baselines |
| `packages/decisions/src/prompts.ts` | Decisions prompt versions and model-facing contracts |
| `apps/background-jobs/src/notifications/postActivitySummary.prompt.ts` | Current post-activity summary prompt |
| `.agents/skills/notifications/` | Deterministic notification ownership boundary |
| Former `.agents/skills/decision-evals/SKILL.md` | Migrated Decisions commands, graph semantics, and known failure modes |

### Primary external guidance

| Source | Contribution |
| --- | --- |
| [OpenAI evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices) | Task-specific datasets, real distributions, continuous evaluation, human calibration, tool and agent evaluation |
| [OpenAI graders](https://developers.openai.com/api/docs/guides/graders) | Deterministic versus semantic graders, calibration, and reward-hacking risks |
| [OpenAI prompt optimizer](https://developers.openai.com/api/docs/guides/prompt-optimizer) | Dataset and grader prerequisites plus manual review of proposed prompt changes |
| [Anthropic develop tests](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests) | Measurable multidimensional success criteria and code, human, and model grader tradeoffs |
| [Anthropic prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview) | Success criteria and empirical tests before prompt changes; model choice as a cost or latency lever |
| [Promptfoo eval skill](https://github.com/promptfoo/promptfoo/blob/main/.claude/skills/promptfoo-evals/SKILL.md) | Lean router, inspect-first workflow, deterministic assertions first, no-sharing default, grader input completeness |

### Secondary pattern sources

| Source | Contribution |
| --- | --- |
| [Jeffallan prompt-engineer skill](https://github.com/Jeffallan/claude-skills/blob/main/skills/prompt-engineer/SKILL.md) | Compact prompt workflow and focused reference routing |
| [Borghei senior-prompt-engineer skill](https://github.com/borghei/Claude-Skills/blob/main/engineering/senior-prompt-engineer/SKILL.md) | Reference-backed layout and explicit scope limitations |
| [Arjun Prabhulal agent-evaluation skill](https://github.com/arjunprabhulal/agent-skills/blob/main/skills/agent-lifecycle/agent-evaluation/SKILL.md) | Failure clustering, configuration identity, repeated runs, and holdouts |
| [SkillBenchmark](https://github.com/TiesPetersen/SkillBenchmark) | With-and-without controls, blind judging, variance, and token-cost comparison |
| [Agentic Prompting](https://github.com/llcadell/agentic-prompting/blob/main/SKILL.md) | Prompt work as context, contract, verification, and iteration design |

Secondary sources provide patterns, not authority. Current Reintersect behavior and primary vendor
guidance take precedence.

## Adaptation decisions

Adopted:

- a concise router with focused references
- inspect-first, deterministic-first evaluation
- real-distribution, edge, adversarial, and counterfactual cases
- failure clustering and one-variable experiments
- configuration identity, repeated runs, variance, tokens, cost, and latency
- human calibration for model judges
- separate tool selection, arguments, order, recovery, and termination checks
- a provider-neutral runtime with Reintersect-specific domain leaves

Rejected or deferred:

- generic prompt-pattern encyclopedias: too broad for runtime decisions
- universal pass thresholds such as 80 percent: acceptance is task- and risk-specific
- static “clarity scores”: they do not establish task quality
- mandatory multi-agent evaluator loops: cost and complexity require measured need
- replacing Reintersect's Effect eval CLI with Promptfoo or another framework
- depending on OpenAI's hosted prompt optimizer: principles are useful, product dependency is not
  and the referenced dataset-backed workflow has a published deprecation timeline
- confidence intervals for every quick experiment: use them for material, repeated comparisons,
  not as ceremony for small diagnostics
- notification-specific CLI commands or corpus guidance until they exist

## Coverage and stopping rationale

The sources cover workflow, prompt optimization, graders, task-specific metrics, tools and agents,
system behavior, pipeline decomposition, variance, resource accounting, privacy, and repo-specific
commands. Additional skill collection was low-yield after multiple sources converged on the same
core loop; local implementation inspection remained more authoritative for exact behavior.

## Change history

- 2026-08-19: Created the general skill and moved standalone Decisions guidance into routed child
  references. Deferred notification-domain implementation while retaining general notification
  summary evaluation criteria.
- 2026-10-01: Replaced the removed Slack fixture commands with `slack grouping run|compare` in
  `references/eval-cli.md` and added the per-stage model bake-off procedure.
- 2026-10-02: Documented the Slack grouping corpus `2026-10-02.1`: feeds without bot members, human
  alert and update channels, dormant channels and unknown membership, the default `--reveal sample`
  sweep with `--sweep-pages` and `--probe-budget`, the placement, inactive and flag metrics, and
  the run gates. Marked `--reveal none` as a diagnostic now that `search:read` is required, gave
  the sweep's probe order (feed-like first), and dropped the claim that offline runs have no probe
  candidates after reading `packages/slack-export/src/grouping/probes.ts`. Then updated for corpus
  `2026-10-02.3`: the sweep budget that scales with size (`scaledSweepBudget`), page and probe
  alternation, seeded authorship noise, `sweepBudgets` in the artifact identity, and the gates as
  `gates.ts` has them (bot feed recall 0.8 and precision 0.99 under `sample`, placement coverage
  under `sample` and `export`).
- 2026-10-04: The grouping pipeline now serves the chat import's Slack and Discord providers, and its
  pure stages moved from `packages/slack-export/src/grouping` to `packages/chat-import/src/grouping`.
  Noted in `references/eval-cli.md` that the corpus stays Slack-shaped, that the Discord category
  hint is covered by unit tests only, and that Discord content never enters an eval corpus.
