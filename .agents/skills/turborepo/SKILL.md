---
name: turborepo
description: Turborepo task graph, caching, filtering, environment, watch mode, CI, and workspace-package guidance. Use when changing turbo.json or package task scripts, diagnosing cache behavior, selecting affected packages, or restructuring monorepo build boundaries.
---

# Turborepo

Inspect the root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, and affected package manifests
before changing the task graph. The current repository configuration and pinned package version
override generic examples in bundled references.

## Core model

- Put executable task logic in the package that owns it.
- Register/cache the task in `turbo.json` when it participates in the workspace graph.
- Let root scripts delegate to package tasks through `turbo run`.
- Use a root task only when the work is genuinely repository-wide and cannot be owned by a package.
- Declare outputs, inputs, environment variables, persistence, and dependencies according to what
  the task actually reads or writes.
- Do not broaden invalidation or serialize unrelated packages without evidence.
- Use the repository's existing scripts for validation instead of inventing tool versions.

## Route the task

Open only the references needed for the current decision.

| Need | Read |
| --- | --- |
| Configure tasks, dependencies, outputs, persistence, or package overrides | `references/configuration/RULE.md`, then `references/configuration/tasks.md` or `references/configuration/global-options.md` |
| Diagnose cache keys, missed outputs, or remote cache | `references/caching/RULE.md`, then `references/caching/gotchas.md` or `references/caching/remote-cache.md` |
| Filter packages or calculate affected work | `references/filtering/RULE.md`, then `references/filtering/patterns.md` |
| Declare hashed or pass-through environment variables | `references/environment/RULE.md`, then `references/environment/gotchas.md` or `references/environment/modes.md` |
| Change CI execution or remote-cache setup | `references/ci/RULE.md`, then the matching CI reference |
| Use CLI flags or pass arguments to package scripts | `references/cli/RULE.md`, then `references/cli/commands.md` |
| Configure dependency-aware watch behavior | `references/watch/RULE.md` |
| Create packages or change workspace structure/dependencies | `references/best-practices/RULE.md`, then the matching structure, package, or dependency reference |
| Add experimental package boundaries | `references/boundaries/RULE.md` |

For an unlisted problem, begin with the matching `RULE.md`. Do not load the whole reference tree.

## Task configuration checklist

1. Confirm the owning package already has or should have the script.
2. Determine true upstream prerequisites. Use dependency-topology edges only when the package task
   consumes dependency output.
3. Declare cache outputs exactly. Do not cache logs, temporary files, or undeclared side effects.
4. Include configuration and environment inputs that can change output.
5. Mark long-running development tasks persistent and non-cacheable.
6. Confirm filters include the intended package, dependencies, or dependents.
7. Run a dry summary or focused task when diagnosing the graph.

## Repository boundaries

- This is a pnpm workspace; preserve `workspace:*` and `catalog:` conventions.
- Package-manager installation rules in `AGENTS.md` remain authoritative.
- Local application and stateful-service lifecycle belongs to `dev-stacks`, not Turbo configuration.
- Test command selection belongs to `running-tests`.
- Do not turn one temporary local command into a permanent root script without a repeated workflow.

## Validation

- Run the narrow package task directly first when appropriate.
- Run the corresponding root/Turbo task when graph behavior changed.
- Inspect whether a second run is cached only when caching is part of the change.
- Verify expected outputs restore and affected filters select the intended packages.
- Report task selection, cache evidence, and any skipped wider validation separately.
