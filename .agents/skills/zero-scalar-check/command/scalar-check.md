---
description: Audit and fix scalar usage in a Zero query
agent: build
---

Audit the Zero query identified by `$ARGUMENTS` and fix incorrect `{ scalar: true }` options.

## Locate the query

- Resolve `module.queryName` under `packages/zero/src/queries`.
- Treat an explicit file path as authoritative when it is inside `packages/zero/src`.
- For a bare query name, search `packages/zero/src/queries` and report ambiguity instead of
  guessing.

## Prove each scalar claim

Read `.agents/skills/zero-scalar-check/SKILL.md` first. For every `whereExists` or `exists` call:

1. Record fields supplied by the generated relationship in
   `packages/database/generatedZero/schema.ts`.
2. Record equality predicates supplied by the callback and any helper in
   `packages/zero/src/helpers`.
3. Match the combined fields to a primary key, `@unique`, or `@@unique` declaration under
   `packages/database/prisma`.
4. Treat every nested scalar option as a separate proof.

Do not infer scalar safety from helper names, authenticated context, relationship names, seed data,
or the mere presence of an ID-like field. A generated many-relation can be scalar for one callback
when relation correlation plus explicit filters cover a unique key; a status or search predicate is
not unique by itself.

## Report and fix

Report the relation-supplied fields, callback-supplied fields, matching database constraint, current
option, and required action for every candidate. Apply only mechanically proven additions or
removals, then run the focused Zero test and typecheck for the changed query/helper.
