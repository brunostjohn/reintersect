# Schemas and Testing

## Schema ownership

Import `Schema` from `effect`. Define a schema at the package that owns the boundary and infer its
types from the schema:

```ts
export const ApiKeyAccessSchema = Schema.Literal("read", "readWrite");
export type ApiKeyAccess = Schema.Schema.Type<typeof ApiKeyAccessSchema>;
```

- Use strict excess-property decoding for closed public, auth, and persistence boundaries.
- Keep encoded and decoded types distinct when a transform changes representation.
- Use brands for IDs where the owning package already exposes a branded schema; follow the
  repository's CUID-shaped IDs rather than assuming UUIDs.
- Avoid `Schema.Unknown` in public and wire contracts. Internal integration causes may retain an
  unknown original value when the adapter cannot describe it more narrowly and never serializes it.
- Do not maintain a handwritten type that can be inferred from the canonical schema.

## Transforms and defects

Schema decode failures are expected boundary errors. A custom validator throwing or violating its
own declared contract is a defect unless the integration explicitly models that failure. Preserve
this distinction in Promise result wrappers: modeled failures become `{ data: null, error }`, while
defects reject.

## Effect tests

Use `@effect/vitest` for Effect programs:

```ts
import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, Exit } from "effect";

describe("member lookup", () => {
  it.effect("returns a semantic absence error", () =>
    Effect.gen(function* () {
      const exit = yield* findMember("missing").pipe(Effect.exit);
      expect(Equal.equals(exit, Exit.fail(expectedError))).toBe(true);
    }).pipe(Effect.provide(MemberRepositoryTestLayer)),
  );
});
```

Test at the narrowest useful layer:

- pure schema encode/decode and excess-property behavior;
- service behavior with a fixture layer;
- acquisition and finalization with scoped tests;
- interruption and timeout behavior with the test clock where appropriate;
- exact tagged errors and Effect equality;
- adapter defects versus expected failures;
- layer construction and missing-requirement type tests.

Do not call `Effect.runPromise` inside `it.effect`. Promise wrappers should have separate tests that
exercise only the public Promise boundary.
