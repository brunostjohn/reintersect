---
name: zero-frontend
description: Reintersect Svelte Zero conventions for synchronized reads, registered mutations, reactive query states, provider lifecycle, and virtualized lists. Use when building or debugging dashboard UI backed by packages/zero-svelte or packages/zero-virtual-list.
---

# Zero In Svelte

Use the contextual Zero client for dashboard reads and authenticated page mutations when its
identity and runtime fit. Choose another boundary only for a concrete constraint, such as a
service worker that cannot own member/workspace context.

Load `zero-queries` when changing query definitions, `zero-mutations` when changing mutators or
server overrides, and both Svelte skills before editing components.

## Ownership

| Concern | Owner |
| --- | --- |
| Registered queries and mutators | `@reintersect/zero` |
| Svelte provider, query wrapper, and mutation wrapper | `@reintersect/zero-svelte` |
| Virtualized Zero list | `@reintersect/zero-virtual-list` |
| Svelte virtualizer adapter | `@reintersect/virtual-svelte` |
| Dashboard reexports | `$lib/components/zero` |

Inspect current exports and a nearby consumer before adding an adapter. Do not construct a second
Zero instance, mirror synchronized rows into another cache, or manually invalidate Zero after a
mutation.

## Context and reads

- Acquire `useZero()` and `useZeroQuery()` from the established dashboard boundary.
- Pass resource arguments only. ZeroProvider supplies member, organization, and user identity.
- Never pass session identity as a query argument.
- Return `undefined` from a query getter to disable a conditional query.
- Use callback context only when local query choice genuinely depends on it.
- Let context-owned utilities acquire Zero rather than accepting a client dependency bag.

## Query states

Render the reactive query's distinct states:

| State | Meaning |
| --- | --- |
| `loading` | Incomplete with no rows yet |
| `incompleteWithData` | Cached or optimistic rows while server completeness is unknown |
| `notFound` | Complete singular absence or empty collection |
| `error` | Query result is an error |
| `current` | Current row or collection |

A dropped connection can remain incomplete/unknown without producing `error`. Do not build
reconnection solely around the error branch, and do not hide cached rows just because completeness
is pending.

## Mutations

- Invoke registered mutators through contextual `z.mutate(...)`.
- Await the client result when optimistic acceptance gates the next interaction.
- Await the server result when authoritative acceptance gates navigation, destructive completion,
  or success messaging.
- Catch adapter rejection and inspect the resolved result discriminant; settlement alone is not
  success.
- Preserve editable input until the relevant result succeeds.
- Let synchronization update active reads. Do not add refetch loops or cache invalidation.
- Use `useZeroMutation` only when TanStack mutation lifecycle state materially helps the UI.

## Route specialized work

| Need | Read |
| --- | --- |
| Virtual lists, pagination, measurement, skeletons, or row interaction | `references/virtual-lists.md` |
| Conversation rows, composer overlays, permalink targets, or scroll-to-item navigation | `references/threaded-lists-and-navigation.md` |
| Hidden-page wake-up, provider lifecycle, service-worker bridge, or logout cleanup | `references/wake-up-and-lifecycle.md` |
| Push display or worker changes | Load `web-push` |

For ordinary query rendering or mutation handling, do not load the specialized references.

## Completion

- Confirm authorization remains in registered Zero definitions rather than client filtering.
- Confirm loading, incomplete-with-data, complete-empty, error, and success states.
- Confirm mutation rejection preserves recoverable UI state.
- Confirm no duplicate cache, client, refetch, or request state was introduced.
- Run Svelte inspection/autofix plus the narrow owning tests and typecheck.
- Use `dev-stacks` for service-backed or browser validation.
