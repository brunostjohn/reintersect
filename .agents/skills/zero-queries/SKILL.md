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
- Pass `orderBy` only when the resource does not use the default `createdAt` ordering.
- Resolve and authorize any externally supplied cursor within the same collection before using it.
- Use the final returned row ID for the next page. Do not invent signed or opaque cursor formats.

## Scalar subqueries

`{ scalar: true }` is valid only when the relation correlation plus explicit filters can match at most one row. Verify the generated relationship and Prisma uniqueness; a `many` relationship is not automatically non-scalar or scalar. Follow the `zero-scalar-check` skill for the proof and audit workflow.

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
