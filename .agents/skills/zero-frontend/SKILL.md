---
name: zero-frontend
description: Reintersect Svelte Zero conventions. Use when reading synchronized data, invoking Zero mutations, building reactive query state, or using the dashboard ZeroVirtualizer with packages/zero-svelte.
---

# Zero in Svelte

`@reintersect/zero-svelte` owns the Svelte client, provider, reactive query wrapper, and mutation wrapper. The dashboard barrel at `$lib/components/zero` reexports those bindings and adds the app-owned `ZeroVirtualizer`.

Do not exclude Zero reflexively. Dashboard reads and authenticated page mutations should use the
contextual Zero client whenever its identity and mutation contract fit. Choose another boundary
only for a concrete runtime or authorization constraint, such as a service worker that cannot own
Reintersect's member/workspace context.

## Imports and context

```ts
import { mutators, queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "$lib/components/zero";
```

`ZeroProvider` constructs the `Z` wrapper with a context containing `memberId`, `orgId`, and `userId`. Query definitions receive that context on the server. Browser calls pass only resource arguments:

```ts
const circle = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
```

Never pass session identity as query arguments. Returning `undefined` from the getter disables a conditional query:

```ts
const conversation = useZeroQuery(() =>
  conversationId ? queries.posts.thisPost({ postId: conversationId }) : undefined,
);
```

Use the callback's `ctx` only when choosing a query locally genuinely depends on client context; it is not an argument forwarding mechanism.

Context-owned utilities acquire `useZero()` themselves instead of requiring callers to pass a
`Z`. If the same utility intentionally runs both inside and outside `ZeroProvider`, check
`hasContext(ZERO_CONTEXT_KEY)` before acquisition and skip Zero-specific cleanup outside the
provider. Never construct a second Zero instance as a fallback.

## Reactive query state

`useZeroQuery` returns a reactive `Query` with:

| Member | Meaning |
| --- | --- |
| `current` | Current singular row, array, or `undefined` |
| `details` | Raw Zero result details |
| `complete` | Server-confirmed result is complete |
| `incomplete` | Result is still unknown and may already have local rows |
| `loading` | Incomplete with no data |
| `incompleteWithData` | Incomplete with cached or optimistic data |
| `notFound` | Complete singular absence or empty collection |
| `error` | Query error details when the result type is `error` |
| `refetch()` | Explicitly rematerialize the query |

Render from these states instead of maintaining a duplicate request cache. Mutations flow into active Zero views automatically; do not refetch after every write.

```svelte
{#if circle.loading}
  <CircleSkeleton />
{:else if circle.error}
  <ErrorState error={circle.error} onRetry={() => circle.refetch()} />
{:else if circle.notFound}
  <NotFound />
{:else if circle.current}
  <CircleView circle={circle.current} refreshing={circle.incompleteWithData} />
{/if}
```

## Mutations

Use `useZero()` and registered `mutators`. The returned client and server promises resolve to a discriminated result; they may also reject at the adapter boundary.

```ts
const z = useZero();

const { client, server } = z.mutate(mutators.comment.edit({ id: commentId, content }));
const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

if (optimistic.type === "error") {
  showError(optimistic.error);
  return;
}

const authoritative = await server.catch((error) => ({ type: "error" as const, error }));
if (authoritative.type === "error") showError(authoritative.error);
```

- Await `client` when local optimistic acceptance gates the next UI action.
- Await `server` when navigation, destructive confirmation, or success messaging requires authoritative acceptance.
- Always inspect `result.type`; a settled result is not necessarily successful.
- Preserve editable input until the relevant result succeeds.
- Do not build retry loops or cache invalidation around mutations.
- `useZeroMutation` is available when TanStack mutation state callbacks are useful; direct `z.mutate(...)` remains the normal lightweight path.

## Waking a hidden client

`z.wakeUp(options?)` forwards to the pinned Zero visibility-watcher wake mechanism.
`z.connection.connect()` is not an equivalent replacement: the hidden connection loop remains
gated by `DocumentVisibilityWatcher`.

- `z.wakeUp()` treats a runnable hidden page as active and restarts the normal hidden disconnect
  timer. Repeated calls reset that timer. The current pinned Zero interval is five minutes; verify
  the installed source instead of treating that duration as a public API.
- `z.wakeUp({ keepAlive: true })` keeps the current hidden period active until the next real
  visibility cycle.
- A visible-to-hidden transition restores normal sleeping, and stale timers must not hide an
  actually visible page.
- It is safe for closed clients and runtimes without `document`.
- A service worker cannot execute page Zero. It posts `{ type: "wakeUpZero" }`; a listener beneath
  `ZeroProvider` calls the contextual `z.wakeUp()`.
- Page-created browser-notification delivery also calls `z.wakeUp()`.
- Worker messaging cannot force a frozen/discarded page to execute or make a hidden page visible.

This API patches pinned Zero internals. Inspect the installed Zero source and retain focused
visibility-watcher tests on every Zero upgrade. Read the `web-push` skill before changing the
service-worker message bridge or notification-delivery wake behavior.

## Virtualized lists

`ZeroVirtualizer` is dashboard-owned. Its current query API is four explicit functions, not a generic query-plus-args object:

```svelte
<ZeroVirtualizer
  scrollRef="mainContent"
  getSingleQuery={(id) => queries.circles.postById({ circleSlug: data.slug, id })}
  getPageQuery={(limit, start, dir) =>
    queries.circles.postsInCircle({ circleSlug: data.slug, limit, start, dir })}
  toStartRow={(row) => row}
  getRowKey={({ id }) => id}
  itemSize={240}
>
  {#snippet children(item)}
    <MessageBoardPostPreview post={item} teamSlug={data.slug} />
  {/snippet}

  {#snippet skeleton()}
    <PostPreviewSkeleton />
  {/snippet}

  {#snippet empty()}
    <MessageBoardEmptyState />
  {/snippet}

  {#snippet error(error)}
    <ErrorState {error} />
  {/snippet}
</ZeroVirtualizer>
```

Required behavior:

- `getPageQuery(limit, start, dir)` returns the registered paginated query.
- `getSingleQuery(id)` supports permalink and anchor resolution.
- `toStartRow(row)` supplies the cursor shape accepted by the page query.
- `getRowKey(row)` returns a stable unique ID.
- Use keyed snippets/blocks for nested collections and supply loading, empty, and error states.

## API-key settings data

Dashboard API-key screens subscribe to `queries.developer.apiKeys({})`, which reads Better Auth's
existing `apikey` table scoped by injected `userId`. Strictly decode `{ access, memberId }` from
each metadata string, filter the active member, and explicitly construct the display model. Never
spread raw synchronized rows into component props or forward their stored key/hash, permissions,
or rate-limit fields. Zero owns synchronization after create and revoke operations; do not add a
manual cache or refetch loop.

## Completion

- Confirm the component is under `ZeroProvider` and imports registered contracts from `@reintersect/zero`.
- Test loading, incomplete-with-data, complete, not-found, and error states where relevant.
- Test both client and server mutation failure paths for consequential writes.
- Run `pnpm --filter @reintersect/zero-svelte test` and `pnpm --filter @reintersect/zero-svelte typecheck`.
- For dashboard components, follow the `svelte-code-writer` and `svelte5-best-practices` skills and run the dashboard checks.
