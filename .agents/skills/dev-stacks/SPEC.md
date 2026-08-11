# Dev Stacks Skill Specification

## Intent

Make the repository controller the mandatory lifecycle boundary whenever Reintersect work needs
local applications or stateful services. Prevent agents in concurrent worktrees from sharing or
destroying ports, data, processes, browser origins, or E2E resources.

## Scope

In scope:

- persistent development stacks and optional application profiles;
- service URLs, logs, tmux panes, containers, and webhook tunnels;
- service-backed database, Redis, Meilisearch, and Zero commands;
- Playwright infrastructure and cleanup;
- exact current-worktree teardown and proven-stale garbage collection.

Out of scope:

- isolated unit tests, typechecks, builds, and service-free code generation;
- Mintlify preview;
- production, staging, CI, deployment, or Kubernetes lifecycle;
- generic Docker, tmux, Portless, or Compose guidance outside Reintersect.

## Users and trigger context

- Primary users: human contributors and coding agents working in Git worktrees.
- Common requests: run the app, open a local URL, debug a worker, use local data, run Playwright,
  inspect logs, expose a webhook, reset a dev stack, or resolve a port/container collision.
- Should not trigger for: static review, isolated package checks, docs preview, remote environment
  investigation, deployment, or generic tooling questions.

## Runtime contract

- Required first action: inspect `pnpm stack status --json` before starting local services.
- Required default: reuse matching persistent state and leave it running after the task.
- Required command boundary: use `pnpm stack` for lifecycle and `stack exec` for service-backed
  commands.
- Required E2E boundary: use `stack e2e` and let it clean its own subnamespace.
- Non-negotiable constraints: never guess ports or ownership, never stop global Portless, never
  directly tear down Compose resources, and fail closed on ownership ambiguity.
- Expected bundled runtime files: `SKILL.md` only.

## Source and evidence model

Authoritative sources:

- `packages/dev-stack/src/cli.ts` and its package tests;
- root scripts in `package.json`;
- `docs/development.mdx`, `docs/packages/dev-stack.mdx`, and reference pages;
- root and nearest `AGENTS.md` files.

Useful improvement sources:

- lifecycle race or ownership review findings;
- failures caused by fixed ports, direct Compose, stale aliases, or cross-worktree data;
- controller command or JSON contract changes;
- agent examples that chose unsafe or redundant local setup.

Do not store secrets, log contents, ownership tokens, private provider URLs, or customer data in
skill evidence.

## Reference architecture

- `SKILL.md` contains the complete runtime decision and safety policy.
- `SPEC.md` contains scope, triggers, evidence, and maintenance requirements.
- `SOURCES.md` contains provenance, decisions, coverage, and known gaps.
- No runtime references, scripts, assets, hooks, or provider-specific mechanics are required.

## Validation

- Run the repository skill validator.
- Compare every command to the CLI help and parser.
- Maintain positive and negative trigger query sets in `SOURCES.md`.
- Search first-party instructions for deleted supervisors, fixed ports, unscoped aliases, and
  direct teardown.
- Require focused formatting and `git diff --check` for every skill change.

## Known limitations

- Prompt guidance cannot technically prevent direct commands.
- External development provider side effects are not isolated.
- Full production-mode PWA preview is not yet worktree-safe and must not be presented as a stack
  workflow until its root scripts are migrated.

## Maintenance notes

- Update `SKILL.md` when command behavior, safety boundaries, or trigger scope changes.
- Update `SOURCES.md` when evidence, operational failures, or validation results change.
- Update agent routing and first-party docs in the same change as a lifecycle contract change.
