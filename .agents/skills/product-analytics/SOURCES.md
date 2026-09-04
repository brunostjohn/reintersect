# Product Analytics Sources

| Source | Trust | Contribution |
| --- | --- | --- |
| `AGENTS.md` | Authoritative | Global user-outcome requirement and repository boundaries |
| `packages/effect/src/services/analytics/` | Authoritative | Typed backend events and non-blocking capture behavior |
| `apps/dashboard/src/lib/analytics/` | Authoritative | Typed frontend events and browser capture behavior |
| `.agents/skills/zero-mutations/SKILL.md` | Authoritative | Post-commit ownership through `defer(...)` |

## Decisions

- Adopted: inline, provider-agnostic workflow with no scripts or optional references.
- Adopted: backend ownership for committed outcomes and frontend ownership for UI-local intent.
- Rejected: duplicating the complete policy across every implementation skill.
- Deferred: KPI and dashboard design, which require a product-specific measurement brief.

## Coverage

- Happy path: committed user outcome captured once at its owner.
- Failure path: terminal failure uses a closed category and cannot break the action.
- Negative path: pure refactors and invisible retries do not emit product events.
- Privacy path: content, secrets, paths, URLs, checksums, and raw errors are excluded.

Further source collection is low-yield until the analytics infrastructure or product measurement
strategy changes.
