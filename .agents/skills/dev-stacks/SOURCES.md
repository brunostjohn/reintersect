# Dev Stacks Skill Sources

## Source inventory

| Source | Trust | Contribution |
| --- | --- | --- |
| `packages/dev-stack/src/cli.ts` | Primary | Command names, arguments, profiles, and dispatch behavior. |
| `packages/dev-stack/src/*.test.ts` | Primary | Registry, process, tmux, lifecycle, interruption, and output behavior. |
| `package.json` | Primary | Root aliases and supported human workflows. |
| `docs/packages/dev-stack.mdx` | Primary | Ownership and teardown invariants. |
| `docs/development.mdx` | Primary | Human workflow and JSON contracts. |
| Independent adversarial PR review | Operational | Race, process ownership, secret-output, and stack-exec corrections. |

## Decisions

| Decision | Status | Reason |
| --- | --- | --- |
| Add one dedicated repository skill | Adopted | Lifecycle safety crosses testing and domain skills and needs one authority. |
| Use compact inline guidance | Adopted | Every invocation needs the same preflight, command choice, and safety rules. |
| Add runtime references or scripts | Rejected | The CLI already implements deterministic behavior; another execution layer would duplicate it. |
| Use hooks for enforcement | Rejected | Portable prompt guidance is sufficient and avoids provider-specific mutation. |
| Require the stack for service-free checks | Rejected | Unit tests, typechecks, builds, and docs preview should stay fast and isolated. |
| Stop stacks started by agents | Rejected | Persistent state is intentionally reusable; only E2E owns automatic cleanup. |
| Treat direct Compose as a normal fallback | Rejected | It bypasses registry ownership and exact-project teardown protection. |

## Coverage

| Dimension | Evidence | Status |
| --- | --- | --- |
| Preconditions | Status JSON and lease tests | Covered |
| Happy path | Start, up, dev, URL, exec, tail, logs, E2E, and tunnel commands | Covered |
| Failure handling | Profile conflict, retained exit, process identity, interruption, and command failures | Covered |
| Safety | Exact worktree, Compose, tmux, Portless, volume, and GC ownership | Covered |
| Output | Human summaries and secret-free JSON contracts | Covered |
| Cleanup | Persistent retain policy and E2E automatic teardown | Covered |
| Version variance | Registry v2 is intentionally unshipped and migration-free | Covered |

## Trigger checks

Should trigger:

- "start the backend and dashboard in this worktree"
- "what URL is my local Zero cache using?"
- "run this migration against my dev database"
- "validate the dashboard PWA and MCP server in a browser"
- "tail the worker logs without attaching tmux"
- "run one authenticated Playwright project"
- "expose the API for an inbound Stripe webhook"
- "clean stacks belonging to deleted worktrees"

Should not trigger:

- "run this isolated Vitest file"
- "typecheck the SDK package"
- "review this Effect service"
- "preview the Mintlify docs"
- "inspect a production deployment"
- "show me generic Docker Compose syntax"

## Gaps

- Full production-mode PWA preview still uses legacy fixed-port scripts and is not represented as
  worktree-safe.
- Local isolation cannot contain external provider side effects.
- The skill provides behavioral enforcement, not a shell-level command denylist.

## Retrieval stop

The controller source, tests, root aliases, current docs, and adversarial review cover the full
workflow-process contract. Additional generic Docker, tmux, or Playwright sources would repeat
mechanics already owned by the repository and are intentionally excluded.
