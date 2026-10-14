---
name: zero-scalar-check
description: Audit Reintersect Zero scalar subqueries. Use when adding or reviewing scalar true on whereExists or exists, changing Prisma uniqueness, changing generated relationships, or investigating incorrect scalar query results.
---

# Zero Scalar Safety

`{ scalar: true }` tells Zero that a correlated subquery can match at most one row. It is a performance claim, not an access-control feature. Prove the claim from relationship correlation and database uniqueness before adding it.

## Sources of truth

Inspect all of these for the relation under review:

1. The query or helper in `packages/zero/src/queries` or `packages/zero/src/helpers`.
2. The generated `one(...)`/`many(...)` relationship in `packages/database/generatedZero/schema.ts`.
3. Primary keys, `@unique`, and `@@unique` declarations in `packages/database/prisma/*.prisma`.

Do not infer uniqueness from naming, session context, expected seed data, or current production cardinality.

## Proof procedure

For each scalar subquery:

1. Record the outer table and relationship.
2. Record equality predicates contributed implicitly by the generated relationship.
3. Add equality predicates applied by the helper or inline callback.
4. Match the combined fields to a primary or unique key on the destination table.
5. Confirm nullable fields or non-equality predicates do not weaken the proof.
6. Repeat the proof independently for every nested `{ scalar: true }`.

A generated `one` relationship targeting a primary/unique key is scalar by construction. A generated `many` relationship may still be scalar for a particular callback when the correlation plus explicit filters cover a unique key.

## Uniqueness is necessary but not sufficient: prove resolvability too

Zero does not merely assert cardinality. It **pre-resolves the subquery to a concrete id and rewrites the predicate as `where(<foreignKey>, <resolvedId>)`**. The subquery must therefore resolve to one id from literal arguments alone, independently of the outer row. A subquery that matches at most one row *per outer row* but many rows overall is not eligible.

Since Zero 1.10 the server honors the hint only when every column of the destination's primary key, or of a key declared with `.unique()`, is pinned to a literal with `=`; otherwise it silently runs a plain `EXISTS`, and the query types reject `{ scalar: true }` at compile time. That check is vacuous when the callback ends in another scalar gate: Zero types a relationship's `sourceField` as every column, so the inner gate looks like it pins the whole parent key. `builder.team.whereExists("teamMembers", isTeamMember(ctx), { scalar: true })` typechecks although only `memberId` is literal, so run the proof procedure below for every nested scalar. Declared unique keys are generated from Prisma `@@unique` and `@unique` (see `patches/prisma-zero@0.1.3.patch`), so a key Prisma knows about is usable; a uniqueness only enforced by writers is not. Pins travel through `Query`'s `TPinned` type parameter, so a helper typed `<T extends Query<"table", BuilderSchema>>(q: T)` hides pins applied inside it: apply the literal `.where` after the helper, or type the helper over `<TReturn, TPinned extends string = never>`. On Zero 1.8 an ineligible scalar returned **zero rows** instead of falling back; treat older notes describing empty feeds as that version's behavior.

`Team.teamMembers` shows the difference. It is correlated by `Team.id = TeamMember.teamId`, `isTeamMember(ctx)` adds `TeamMember.memberId = ctx.memberId`, and `@@unique([teamId, memberId])` proves at most one row per team. Cardinality holds, yet this returns zero rows, because `memberId` alone matches one row per team the caller belongs to, leaving no single id to resolve:

```ts
builder.team.whereExists("teamMembers", isTeamMember(ctx), { scalar: true });
```

The fix is not to abandon the scalar. It is to **pass the literal id down** so every column of the unique key is pinned. `isTeamMemberByTeamId(ctx, teamId)` adds `teamId` to the same helper, which covers `@@unique([teamId, memberId])` with two literals and resolves to exactly one row:

```ts
export const isTeamMemberByTeamId =
  (ctx: WithMemberId, teamId: string) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    isTeamMember(ctx)(q.where("teamId", "=", teamId));
```

`hasAccessToTeam` then makes every level scalar, because each one is pinned by a literal:

```ts
q.where("id", "=", teamId)
 .whereExists("teamMembers", isTeamMemberByTeamId(ctx, teamId), { scalar: true });
```

zero-cache checks the pinned columns against the replica's unique indexes (`tableSpec.uniqueKeys` in `zqlite/src/resolve-scalar-subqueries.ts`), not the client schema's `.unique()` keys. A unique index zero-cache skipped at sync (see the foreign-key note in `docs/architecture/zero.mdx`) makes a typechecking scalar silently run as a plain `EXISTS`. An honored scalar is rewritten to a literal filter before planning, so it never counts toward the planner's nine-join budget.

Whenever a scalar claim fails, check first whether an id already in scope can be threaded into the subquery, before concluding the relation is ineligible. Non-key predicates such as `disabled = false` do not defeat resolvability; they filter the single resolved row, and correctly resolve to nothing when it fails.

Note that a scalar rewrite already contributes its own equality predicate, so an explicit `.where("teamId", "=", teamId)` alongside it is redundant. Deleting one is safe, but assert in a test that rows cannot leak from other parents, because ordering and parent-containment assertions will not catch it.

## Unsafe examples

This can match many rows because `teamId` plus `disabled` is not unique:

```ts
builder.team.whereExists(
  "teamMembers",
  (query) => query.where("disabled", "=", false),
  { scalar: true },
);
```

Search, range, membership, and status predicates do not establish uniqueness by themselves:

```ts
query.whereExists("members", (member) => member.where("name", "ILIKE", `%${search}%`), {
  scalar: true,
});
```

Remove `scalar: true` unless another equality predicate plus the relation correlation covers a declared unique key.

## Nested queries

Scalar safety does not propagate inward or outward. Prove each option separately. Nesting works when every level is pinned by a literal id, because the innermost subquery resolves first and its rewrite leaves a plain column filter that keeps the level above it resolvable:

```ts
builder.teamMessageBoardPostEvent.whereExists(
  "rootPost",
  (post) =>
    post
      .where("id", "=", postId)
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  { scalar: true },
);
```

- Inner proof: `Team.id` is the primary key and `teamId` is a literal argument, so the subquery resolves to one id and rewrites to `TeamMessageBoardPost.teamId = <id>`.
- Outer proof: `TeamMessageBoardPost.id` is the primary key and `postId` is a literal argument, so the subquery resolves to one id and rewrites to `TeamMessageBoardPostEvent.rootPostId = <id>`.

Authorization survives the rewrite: when the caller is not a member, the inner subquery resolves to no id, so the outer one resolves to nothing and the query returns no rows.

The same rules apply to `exists(...)` inside expression builders.

## Audit workflow

Find every declaration and inspect its callback, including helpers:

```sh
rg -n 'scalar:\s*true' packages/zero/src
rg -n 'whereExists\(|exists\(' packages/zero/src/queries packages/zero/src/helpers
rg -n '@@unique|@unique|@id' packages/database/prisma
rg -n 'relationships\(|one\(|many\(' packages/database/generatedZero/schema.ts
```

For each hit, record a short proof such as:

```text
team.teamMembers -> relation supplies teamId; helper supplies memberId;
TeamMember @@unique([teamId, memberId]); scalar safe.
```

If the proof depends on a helper, inspect the helper implementation rather than its name. If the proof depends on a schema change not yet generated, regenerate the Zero schema before accepting the optimization.

## Tests and completion

- Add a helper/query test with multiple destination rows so accidental first-row behavior cannot hide an unsafe claim.
- Cover the matching identity and at least one non-matching identity.
- Run `pnpm --filter @reintersect/zero test` and `pnpm --filter @reintersect/zero typecheck`.
- Re-run the scalar search after changing relationships or unique constraints.
- When uniqueness cannot be demonstrated mechanically, omit `{ scalar: true }`.
