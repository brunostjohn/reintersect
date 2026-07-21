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

## Safe many-relation example

`Team.teamMembers` is generated as a `many` relationship correlated by `Team.id = TeamMember.teamId`. `isTeamMember(ctx)` adds `TeamMember.memberId = ctx.memberId`. Prisma declares `@@unique([teamId, memberId])`, so the combined predicate can match at most one row:

```ts
builder.team.whereExists("teamMembers", isTeamMember(ctx), { scalar: true });
```

The scalar proof is the composite unique key, not the fact that `memberId` came from authenticated context.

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

Scalar safety does not propagate inward or outward. Prove each option separately:

```ts
builder.team.whereExists(
  "teamMembers",
  (teamMember) =>
    teamMember
      .where("memberId", "=", ctx.memberId)
      .whereExists("member", (member) => member.where("id", "=", ctx.memberId), {
        scalar: true,
      }),
  { scalar: true },
);
```

- Inner proof: `Member.id` is the primary key.
- Outer proof: relationship-supplied `teamId` plus filtered `memberId` matches `TeamMember`'s composite unique key.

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
