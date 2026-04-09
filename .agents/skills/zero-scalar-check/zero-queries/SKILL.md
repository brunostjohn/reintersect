---
name: zero-queries
description: Zero query patterns for the Reintersect codebase. Use when creating, modifying, or debugging Zero queries with defineQuery, ZQL helpers, pagination, and scalar subqueries.
version: 1.0.0
---

# Zero Queries

This skill covers patterns for creating Zero queries in the Reintersect backend. Queries live in `apps/backend/src/queries/` and use the `@rocicorp/zero` query builder wrapped with Effect Schema validation.

## Quick Reference

| Pattern | Usage |
|---------|-------|
| `defineQuery` | Wrap all queries with Effect Schema validation |
| `args` | Explicitly passed parameters (what you're looking for) |
| `ctx` | Session context: `{ memberId, userId, orgId }` (who is asking) |
| `{ scalar: true }` | Performance optimization for unique subqueries |
| ZQL helpers | Reusable auth/filter callbacks from `@/zero/helpers` |

## Defining a Query

Every query uses `defineQuery` from `@/zero/effect/query`:

```typescript
import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";

export const myQueries = {
  byId: defineQuery(
    Schema.Struct({
      entityId: Schema.String,
    }),
    ({ args: { entityId }, ctx }) =>
      builder.entity
        .where("id", "=", entityId)
        .where("orgId", "=", ctx.orgId)
        .one(),
  ),
};

export type ByIdResult = QueryResultType<typeof myQueries.byId>;
```

**Key points:**
- First argument: Effect `Schema.Struct(...)` that validates `args`
- Second argument: Function receiving `{ args, ctx }` returning a Zero query
- `args` — explicitly passed parameters
- `ctx` — session context (`{ memberId, userId, orgId }`) always available
- Export result types using `QueryResultType<typeof query>`

## Query Methods

| Method | Description |
|--------|-------------|
| `.where("field", "=", value)` | Equality filter. Also supports `"!="`, `"IN"`, `"IS"`, `"ILIKE"` |
| `.where(({ or, and, cmp, not, exists }) => ...)` | Expression factory for complex conditions |
| `.whereExists("rel", cb, opts?)` | Filter by existence of related rows |
| `.related("rel", cb?)` | Include related data in result. Nestable |
| `.one()` | Return single row or `undefined` instead of array |
| `.orderBy("field", "asc" \| "desc")` | Sort results |
| `.limit(n)` | Cap returned rows |
| `.start({ id }, opts?)` | Cursor-based pagination |

## ZQL Helpers

Shared helpers live in `@/zero/helpers`. Import what you need:

```typescript
import {
  bySlug,
  hasAccess,
  hasName,
  isActive,
  isMember,
  isTeamMember,
  myPostSub,
  paginate,
  paginateOptional,
  postReactions,
  WithPagination,
} from "@/zero/helpers";
```

### Helper Types

**Low-level helpers** — plain callbacks, no context:
```typescript
.whereExists("user", hasName)
.whereExists("member", isActive)
.related("reactions", postReactions)
```

**HOC-style helpers** — parameterized by context:
```typescript
// Auth validation (scalar-safe on one-to-one relationships)
.whereExists("user", isUser(ctx), { scalar: true })
.whereExists("member", isMember(ctx), { scalar: true })

// Team access (NOT scalar on teamMembers — use without { scalar: true })
.whereExists("teamMembers", isTeamMember(ctx))
.whereExists("team", hasAccess(ctx))

// Team by slug (scalar-safe — slug+orgId is unique)
.whereExists("team", bySlug(ctx, circleSlug), { scalar: true })
```

### Composing Helpers

```typescript
.whereExists(
  "team",
  (q) => bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx)),
  { scalar: true },
)
```

## Scalar Subqueries

Scalar subqueries are a **performance optimization**. Instead of a join at query time, Zero pre-resolves the subquery and rewrites it as a simple equality check.

### Rules for Scalar Subqueries

1. The subquery **must return at most one row** — constrain by `id` (primary key) or another unique field combination
2. Best for **stable lookup data** (user IDs, org IDs, team identity)
3. For `team` lookups, `slug + orgId` is unique, so qualifies
4. `id` alone always qualifies (it's the primary key)

### Making a Query Scalar

Add the relevant `id` constraint:

```typescript
// NOT scalar — no unique constraint:
.whereExists("member", (q) => q.where("deactivated", "=", false))

// SCALAR — added id constraint:
.whereExists(
  "member",
  (q) => q.where("id", "=", memberId).where("deactivated", "=", false),
  { scalar: true },
)
```

### Nested Scalar Chains

Apply `{ scalar: true }` at each level when the constraint holds:

```typescript
.whereExists(
  "organization",
  (q) => q.where("id", "=", orgId).whereExists(
    "members",
    (q) => q.where("id", "=", memberId).where("deactivated", "=", false).whereExists(
      "user",
      (q) => q.where("id", "=", userId),
      { scalar: true },
    ),
    { scalar: true },
  ),
  { scalar: true },
)
```

### When NOT to Use Scalar

- ILIKE search queries (multiple rows can match)
- `whereExists` on a many-relationship where you don't have the id
- Inside `.related()` callbacks iterating unknown rows
- `exists()` in expression builders matching multiple rows

## Pagination

Use the pagination helpers from `@/zero/helpers/pagination`:

```typescript
import { WithPagination, paginate, paginateOptional } from "@/zero/helpers";

// Required pagination
export const paginatedQuery = defineQuery(
  Schema.Struct({ teamId: Schema.String }).pipe(WithPagination()),
  ({ args: { teamId, limit, dir, start }, ctx }) =>
    paginate(
      builder.post.where("teamId", "=", teamId),
      { limit, dir, start },
    ),
);

// Optional pagination (all fields optional)
export const optionalPaginatedQuery = defineQuery(
  Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
  ({ args: { circleSlug, limit, dir, start }, ctx }) =>
    paginateOptional(
      builder.post.whereExists("team", bySlug(ctx, circleSlug), { scalar: true }),
      { limit, dir, start },
    ),
);
```

| Helper | Description |
|--------|-------------|
| `WithPagination()` | Pipeable combinator adding required `limit`, `dir`, `start` fields |
| `WithPagination({ optional: true })` | Pipeable combinator adding optional pagination fields |
| `paginate(query, args)` | Applies ordering, limit, and cursor (required pagination) |
| `paginateOptional(query, args)` | Applies if provided; defaults to `desc` order |

## Registering Queries

Add new query modules to `apps/backend/src/queries/index.ts`:

```typescript
import { defineQueries } from "@reintersect/database/zero";
import { myQueries } from "@/queries/myModule";

export const queries = defineQueries({
  // ... existing queries
  myModule: myQueries,
});
```

## Complete Example

```typescript
import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import {
  bySlug,
  hasAccess,
  isTeamMember,
  myPostSub,
  paginateOptional,
  postReactions,
  WithPagination,
} from "@/zero/helpers";

export const circleQueries = {
  // Simple query with one()
  byId: defineQuery(
    Schema.Struct({ circleId: Schema.String }),
    ({ args: { circleId }, ctx }) =>
      builder.team
        .where("id", "=", circleId)
        .whereExists("teamMembers", isTeamMember(ctx), { scalar: true })
        .one(),
  ),

  // Query with related data
  thisCircle: defineQuery(
    Schema.Struct({ circleSlug: Schema.String }),
    ({ args: { circleSlug }, ctx }) =>
      builder.team
        .where("slug", "=", circleSlug)
        .where("orgId", "=", ctx.orgId)
        .whereExists("teamMembers", isTeamMember(ctx), { scalar: true })
        .related("teamMembers", (q) =>
          q
            .where("disabled", "=", false)
            .whereExists("member", (q) => q.where("deactivated", "=", false))
            .related("member", (q) => q.related("user").one())
            .where("memberId", "!=", ctx.memberId)
            .orderBy("createdAt", "desc"),
        )
        .one(),
  ),

  // Paginated query with helpers
  postsInCircle: defineQuery(
    Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
    ({ args: { circleSlug, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.teamMessageBoardPost
          .whereExists(
            "team",
            (q) =>
              bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx), {
                scalar: true,
              }),
            { scalar: true },
          )
          .related("reactions", postReactions)
          .related("author", (q) => q.related("user").one())
          .related("subscribers", myPostSub(ctx)),
        { limit, dir, start },
      ),
  ),

  // Search query with ILIKE (NOT scalar)
  searchMembers: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      searchValue: Schema.optional(Schema.String),
    }),
    ({ args: { circleSlug, searchValue }, ctx }) =>
      builder.member
        .where("deactivated", "=", false)
        .whereExists("user", (q) =>
          (searchValue?.trim()?.length ?? 0) > 0
            ? q.where(({ or, cmp }) =>
                or(
                  cmp("firstName", "ILIKE", `%${searchValue}%`),
                  cmp("lastName", "ILIKE", `%${searchValue}%`),
                  cmp("email", "ILIKE", `%${searchValue}%`),
                ),
              )
            : q,
        )
        .related("user")
        .orderBy("createdAt", "desc"),
  ),
};

// Export result types
export type CircleByIdResult = QueryResultType<typeof circleQueries.byId>;
export type ThisCircleResult = QueryResultType<typeof circleQueries.thisCircle>;
export type PostsInCircleResult = QueryResultType<typeof circleQueries.postsInCircle>;
export type SearchMembersResult = QueryResultType<typeof circleQueries.searchMembers>;
```

## Anti-Patterns

```typescript
// WRONG - Using ctx fields without validation
builder.post.where("authorId", "=", ctx.memberId) // Missing access check

// CORRECT - Always verify access
builder.post
  .whereExists("team", hasAccess(ctx), { scalar: true })
  .where("authorId", "=", ctx.memberId)

// WRONG - scalar: true on many-relationship without id constraint
.whereExists("teamMembers", (q) => q.where("disabled", "=", false), { scalar: true })

// CORRECT - Either add id constraint or remove scalar
.whereExists("teamMembers", (q) => q.where("memberId", "=", ctx.memberId), { scalar: true })
// OR
.whereExists("teamMembers", (q) => q.where("disabled", "=", false)) // No scalar

// WRONG - Inline complex auth logic
.whereExists("team", (q) =>
  q.where("orgId", "=", ctx.orgId).whereExists("teamMembers", (q) =>
    q.where("memberId", "=", ctx.memberId).where("disabled", "=", false)
  )
)

// CORRECT - Use helpers
.whereExists("team", hasAccess(ctx), { scalar: true })
```
