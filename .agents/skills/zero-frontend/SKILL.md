---
name: zero-frontend
description: Zero frontend query patterns for the Reintersect dashboard. Use when creating, modifying, or debugging Zero queries in Svelte components with useZeroQuery, ZeroVirtualizer, mutations, and dev tools.
version: 1.0.0
---

# Zero Frontend Queries Skill

This skill covers Zero query patterns for the Reintersect dashboard (SvelteKit frontend).

## Core Concepts

Zero provides offline-first, real-time data synchronization. The frontend uses:
- `useZeroQuery` hook for reactive queries
- `ZeroVirtualizer` component for infinite scroll
- `z.mutate(mutators.xxx)` for mutations
- Dev tools (`Z`) for debugging

## useZeroQuery Hook

**Location**: `apps/dashboard/src/lib/components/zero/useQuery.svelte.ts`

### Basic Usage

The query takes a function that receives the session context (`ctx`) containing `memberId`, `orgId`, and `userId`:

```svelte
<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";

  const q = useZeroQuery((ctx) =>
    queries.circles.postsInCircle({ memberId: ctx.memberId, circleSlug: data.slug })
  );
</script>

{#if q.loading}
  <div>Loading...</div>
{/if}

{#if q.notFound}
  <div>Not found</div>
{/if}

{#if q.current}
  {#if q.incompleteWithData}
    <div>Loading more data...</div>
  {/if}

  {#each q.current as item}
    <div>{item.title}</div>
  {/each}
{/if}

{#if q.error}
  <div>Error</div>
{/if}
```

### Query Properties

The `Query` class exposes these reactive properties:

| Property | Type | Description |
|----------|------|-------------|
| `current` | `T \| T[] \| undefined` | The current query result data |
| `details` | `QueryResultDetails` | Raw details object from Zero |
| `complete` | `boolean` | Has the query completed loading? |
| `incomplete` | `boolean` | Is the query still loading? (could have client data) |
| `loading` | `boolean` | Is the query loading with no data yet? |
| `incompleteWithData` | `boolean` | Is the query loading but has some client data? |
| `notFound` | `boolean` | Has the query completed with no results? |
| `error` | `Error \| undefined` | The error if the query errored |

### Methods

| Method | Description |
|--------|-------------|
| `refetch()` | Force the query to refetch |

### Conditional Queries

Return `undefined` from the query function to disable it:

```typescript
const postQuery = useZeroQuery((ctx) =>
  postId ? queries.posts.singlePost({ postId, memberId: ctx.memberId }) : undefined
);
```

## Query Definition (Backend)

Queries are defined in `apps/backend/src/queries/` and called with args that include the context fields.

### Query Structure

```typescript
// apps/backend/src/queries/posts.ts
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import { bySlug, inAccessibleTeamBySession, myPostSub, postReactions, WithPagination, paginateOptional } from "@/zero/helpers";

export const postsInCircle = defineQuery(
  Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
  ({ args: { circleSlug, limit, dir, start }, ctx }) =>
    paginateOptional(
      builder.teamMessageBoardPost
        .whereExists("team", bySlug(ctx, circleSlug), { scalar: true })
        .whereExists("team", inAccessibleTeamBySession(ctx))
        .related("author", (q) => q.related("user").one())
        .related("reactions", postReactions)
        .related("subscribers", myPostSub(ctx)),
      { limit, dir, start },
    ),
);
```

### Exporting Query Types

```typescript
import type { QueryResultType } from "@reintersect/database/zero";

export type PostsInCircleResult = QueryResultType<typeof postsInCircle>;
```

## ZeroVirtualizer Component

**Location**: `apps/dashboard/src/lib/components/zero/ZeroVirtualizer.svelte`

Handles infinite scroll with virtualization for large lists.

### Basic Usage

```svelte
<script lang="ts">
  import { ZeroVirtualizer } from "$lib/components/zero";
  import { queries } from "@reintersect/database/zero";
  
  const { circleSlug } = $props();
</script>

<ZeroVirtualizer
  query={queries.posts.postsInCircle}
  args={{ circleSlug, limit: 20, dir: "desc" }}
  estimateSize={120}
  overscan={5}
>
  {#snippet children(post)}
    <PostCard {post} />
  {/snippet}
  
  {#snippet skeleton()}
    <PostSkeleton />
  {/snippet}
  
  {#snippet empty()}
    <p>No posts yet</p>
  {/snippet}
  
  {#snippet error(err)}
    <p>Error: {err.message}</p>
  {/snippet}
  
  {#snippet loadingMoreItems()}
    <LoadingSpinner />
  {/snippet}
</ZeroVirtualizer>
```

### Props

| Prop | Type | Description |
|------|------|-------------|
| `query` | `Query` | Zero query definition |
| `args` | `object` | Query arguments (must include pagination: `limit`, `dir`, `start?`) |
| `estimateSize` | `number` | Estimated item height in pixels |
| `overscan` | `number` | Extra items to render outside viewport |
| `horizontal` | `boolean` | Horizontal scrolling mode |
| `class` | `string` | CSS class for container |

### Snippets

| Snippet | Parameters | Description |
|---------|------------|-------------|
| `children` | `(item)` | Renders each item |
| `skeleton` | none | Loading skeleton (initial load) |
| `empty` | none | Empty state |
| `error` | `(error)` | Error state |
| `loadingMoreItems` | none | Loading indicator while fetching more |

## Mutations

Mutations go through the Zero client and return promises for both client-side and server-side resolution.

### Basic Mutation

```typescript
import { z } from "$lib/components/zero/z.svelte";
import { mutators } from "@reintersect/database/zero";

async function createPost() {
  const { client, server } = z.mutate(mutators.post.create({
    id: createId(),
    title: "My Post",
    content: "Post content",
    teamId: circleId,
  }));
  
  // client resolves immediately (optimistic)
  await client;
  
  // server resolves when persisted to server
  await server;
}
```

### Mutation Patterns

```typescript
// Fire and forget (optimistic only)
z.mutate(mutators.comment.create({ ... }));

// Wait for server confirmation
const { server } = z.mutate(mutators.post.delete({ id: postId }));
await server;

// Handle errors
try {
  const { server } = z.mutate(mutators.team.update({ ... }));
  await server;
} catch (error) {
  toast.error("Failed to update");
}
```

## Dev Tools (Z)

**Location**: `apps/dashboard/src/lib/components/zero/Z.svelte.ts`

The `Z` object provides debugging utilities.

### Accessing Internal State

```typescript
import { Z } from "$lib/components/zero/Z.svelte";

// In browser console or component
Z.__views;        // Map of all active views
Z.__mutationMap;  // Map of pending mutations
```

### View Override Methods

For testing loading/error states during development:

```typescript
// Get a specific view
const view = Z.__views.get("posts-list");

// Override states
view?.overrideLoading();      // Force loading state
view?.overrideError();        // Force error state
view?.overrideEmpty();        // Force empty state
view?.overrideIncomplete();   // Force incomplete state
view?.clearOverride();        // Clear override
```

## File Locations

| Purpose | Path |
|---------|------|
| useZeroQuery hook | `apps/dashboard/src/lib/components/zero/useQuery.svelte.ts` |
| Query class | `apps/dashboard/src/lib/components/zero/query.svelte.ts` |
| ZeroVirtualizer | `apps/dashboard/src/lib/components/zero/ZeroVirtualizer.svelte` |
| Z dev tools | `apps/dashboard/src/lib/components/zero/Z.svelte.ts` |
| Zero client init | `apps/dashboard/src/lib/components/zero/z.svelte.ts` |
| Query definitions | `apps/backend/src/queries/*.ts` |
| Query exports | `apps/backend/src/queries/index.ts` |
| Mutator definitions | `apps/backend/src/mutations/client/*.ts` |

## Naming Conventions

| Entity | Convention | Example |
|--------|------------|---------|
| Query variables | `camelCase` | `postsQuery`, `memberData` |
| Query definitions | `camelCase` | `postsInCircle`, `singlePost` |
| Mutator calls | `mutators.<entity>.<action>` | `mutators.post.create`, `mutators.comment.delete` |
| Result types | `PascalCase` + `Result` | `PostsInCircleResult`, `SinglePostResult` |
