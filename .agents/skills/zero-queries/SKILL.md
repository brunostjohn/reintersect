---
name: zero-queries
description: Reintersect Zero query conventions. Use when creating, changing, reviewing, or debugging queries, query helpers, pagination, result types, access filters, or query registration in packages/zero.
---

# Zero Queries

Zero is the dashboard read path. Define shared queries in `packages/zero`; do not add an HTTP read merely to feed a dashboard component, and do not add manual cache invalidation around data already synchronized by Zero.

## Ownership

| Concern | Current source |
| --- | --- |
| Schema, builder, session context | `packages/zero/src` |
| Query definitions | `packages/zero/src/queries` |
| Reusable ZQL filters | `packages/zero/src/helpers` |
| Effect Schema adapter | `@reintersect/zero/effect/query` |
| Query registration | `packages/zero/src/queries/index.ts` |
| Consumer contract | `queries` from `@reintersect/zero` |

Use `@/…` aliases inside `packages/zero`. Consumers must use package exports instead of reaching into source files.

## Define a query

`defineQuery` converts an Effect Schema to Standard Schema for Zero. The schema validates only caller-supplied `args`; Zero injects `ctx` separately.

```ts
import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/builder";
import { defineQuery } from "@/effect/query";
import { bySlug, isTeamMember } from "@/helpers";

export const articleQueries = {
  byId: defineQuery(
    Schema.Struct({ circleSlug: Schema.String, articleId: Schema.String }),
    ({ args: { articleId, circleSlug }, ctx }) =>
      builder.teamMessageBoardPost
        .where("id", "=", articleId)
        .whereExists(
          "team",
          (query) =>
            bySlug(ctx, circleSlug)(query).whereExists("teamMembers", isTeamMember(ctx), {
              scalar: true,
            }),
          { scalar: true },
        )
        .one(),
  ),
};

export type ArticleByIdResult = QueryResultType<typeof articleQueries.byId>;
```

Rules:

- Put resource identifiers, filters, and pagination in `args`.
- Read `memberId`, `orgId`, and `userId` only from injected `ctx`; never accept them as caller arguments.
- Scope the query in ZQL. Client-side filtering is presentation logic, never authorization.
- Reuse helpers from `@/helpers` for established access chains.
- Use `.one()` only when the intended result is singular; its result includes `undefined`.
- Export `QueryResultType<typeof query>` when a consumer needs the inferred result.
- Keep related data explicit with `.related(...)`; do not widen every query for one screen.

## Register and consume

Add the resource object to `packages/zero/src/queries/index.ts`:

```ts
import { defineQueries } from "@reintersect/database/zero";
import { articleQueries } from "@/queries/articles";

export const queries = defineQueries({
  articles: articleQueries,
});
```

Consumers then import the registered contract:

```ts
import { queries } from "@reintersect/zero";

queries.articles.byId({ articleId, circleSlug });
```

Do not pass session fields from the browser. Registration and the package-level type augmentation preserve the injected context type.

## Pagination

Use `WithPagination`, `paginate`, or `paginateOptional` from `@reintersect/zero/helpers`. The current cursor is a raw row ID wrapped as `{ id }`.

```ts
import { paginateOptional, WithPagination } from "@/helpers";

export const list = defineQuery(
  Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
  ({ args: { circleSlug, dir, limit, start }, ctx }) =>
    paginateOptional(
      builder.teamMessageBoardPost.whereExists("team", bySlug(ctx, circleSlug), {
        scalar: true,
      }),
      { dir, limit, start },
    ),
);
```

- Required pagination uses `WithPagination()` and `paginate`.
- Optional pagination uses `WithPagination({ optional: true })` and `paginateOptional`.
- A list that pages in both directions (every `ZeroVirtualList`) uses `paginate` with an `orderBy` ending in `id`, such as `["createdAt", "id"]`, and its cursor carries every one of those columns. Zero completes a single-column order with `id ASC`, so backward pages run `createdAt DESC, id ASC` and forward pages `createdAt ASC, id ASC`; those are not reverses of each other, and rows that share a timestamp are skipped or repeated on the way back. `paginateOptional` orders by one column and suits one-way lists only. The index for a `[column, "id"]` list is `(…equalities, column, id)`, which serves both directions.
- Resolve and authorize any externally supplied cursor within the same collection before using it.
- Use the final returned row ID for the next page. Do not invent signed or opaque cursor formats.

## Scalar subqueries

`{ scalar: true }` is valid only when the relation correlation plus explicit filters can match at most one row. Verify the generated relationship and Prisma uniqueness; a `many` relationship is not automatically non-scalar or scalar. Follow the `zero-scalar-check` skill for the proof and audit workflow.

## Join direction

Leave `flip` unset unless the analyzer measures a gain on the same AST with only the hint changed; record the before and after reads, scans and wall time in the PR. See "Choosing a join direction" in `docs/architecture/zero.mdx`.

- Check agent-conversation access with `accessibleNarrowedAgentConversation(ctx)` when the query has already narrowed the conversations (a relation, a short id list, one or two owners). It keeps every share join parent-driven; the planned `accessibleAgentConversation(ctx)` stays for root lists.
- A gate whose child side is the caller's own few rows (my waiting rows, running runs) can drive the join with `{ flip: true }`.
- Every flippable `EXISTS` doubles the plans zero-cache prices on each hydration, and `elapsed` leaves that time out. Assert hints and scalars in an AST test with `queryJoins` from `#__test__/index`, since `runZQL` ignores both.

## Write fan-out

An edit to a row that many rows point at re-pushes every one of those rows in every window that holds them, and a NULL join key turns every edit into remove plus add. See "Write fan-out" in `docs/architecture/zero.mdx`. Every query author and reviewer checks:

- [ ] **No hot row under a many-to-one path.** Hot means written per message, turn or event: counters, last-activity stamps, read watermarks, turn state, presence. Events to their conversation, messages to their post, card or author, log rows to their thread or stream, and circle rows to their `team` gate are many-to-one. When many rows need one shared row, read it once per distinct id with its own `.one()` query, as `circleChat.streamCard` and `relatedCard` do.
- [ ] **Hot columns come from a 1:1 side table** (`state`, `counts`, `activity`, `head`, `readState`, `presence`), related with `withConversationState`, `withPostCounts`, `withAppStreamActivity`, `withTeamHead`, `withReadState` or `withMemberPresence` only on a hop that pins one parent row (a membership pinned to the caller, a `teamMember` pinned by circle and member). An `exists` on one is `{ flip: false }` and never scalar (`runningConversations`, `failedConversations`, `appStreamsWithEventsSince`), and nothing is related or filtered under it. Read the values through `conversationTurnState`, `postCounts`, `appStreamActivity`, `teamHead`, `teamMemberReadState` or `memberPresence`. App stream "unseen" uses `appActivityAt` / `appActivityAfter` (the counts row's `lastAppEventAt`), never the throttled `lastAppActivityAt` sort key.
- [ ] **Writers skip no-op writes** to any row a query joins, and a sort key that has to stay on a shared row is written at most once per action or throttled (see `zero-mutations`).
- [ ] **No card under a many-to-one hop.** From any root, no path may reach `conversationCard` after a hop that doesn't pin one parent row. The accepted residuals are Activity items (one per member and conversation), status changes (at most 7 per conversation) and the search-only title `exists` filters; anything else reads the card per conversation through `circleChat.streamCard` or `relatedCard`.
- [ ] **No query roots on a side table.** The one exception is Discover (`circles.discoverPage`, `circles.discoverRow`), rooted on `teamHead` with exactly one unscalared `team` gate (`{ flip: true }`) and one `team` relation, because `latestActivityId` is its sort key.
- [ ] **The guard tests pass and cover the change.** `queries/turnStateFanout.test.ts` and `queries/cardFanout.test.ts` walk every registered query through the shared `__test__/queryFanout.ts`, and fail on a query that builds from none of its sampled arguments. Add a new side table to `TURN_STATE_TABLES`, register a new query module in the `QUERY_DEFINITIONS` mirror, and never grow `RESIDUAL_CARD_PATHS` or `HEAD_ROOTED_QUERIES` without the user's approval.

## API-key settings

API-key settings query Better Auth's existing `apikey` table through Zero. Do not add a second
Prisma model, trigger, or projection table. Scope the synchronized query by the injected user:

```ts
export const developerQueries = {
  apiKeys: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.apikey.where("userId", "=", ctx.userId).orderBy("createdAt", "desc"),
  ),
};
```

`memberId` and `access` live in the strict metadata JSON string, so the dashboard decodes that
contract and filters the active member after the user-scoped query. Explicitly copy the display
fields into a separate UI type. Never spread a raw `apikey` row into component props, logs, or
telemetry because the synchronized row also contains the stored key/hash, permissions, and
rate-limit state.

## Tests and completion

- Test helpers and access-sensitive queries with `runZQL` and `createAllDbsLayer({ seed: true })` from `@reintersect/zero/test`.
- Cover the allowed identity, a different member, a different workspace, deactivated membership, pagination boundaries, and singular absence where applicable.
- Run `pnpm --filter @reintersect/zero test` and `pnpm --filter @reintersect/zero typecheck`.
- Confirm the query is registered and consumed through `@reintersect/zero`.
- Confirm no caller-controlled session identifier participates in authorization.
