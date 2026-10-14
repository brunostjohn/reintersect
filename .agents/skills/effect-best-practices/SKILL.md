---
name: effect-best-practices
description: Reintersect's Effect-first conventions for services, layers, errors, schemas, resources, retries, concurrency, collections, adapters, and tests. Use whenever writing, reviewing, or debugging Effect or Effect Platform code.
---

# Effect Best Practices

Use the Effect and language-service versions pinned by the named `effect` catalog in
`pnpm-workspace.yaml`; every Effect-family specifier reads `catalog:effect`. Verify
version-sensitive examples against the installed declarations and source. Inspect nearby code
before introducing a new abstraction; this repository already has services, layers, test fixtures,
and platform adapters for most infrastructure.

## Non-negotiable rules

- Keep internal workflows in `Effect`. Run them only at an application entry point, a callback
  required by another library, or a deliberately Promise-based public facade.
- Relative imports may contain exactly one segment after `./`, such as `./types.ts` or a directory
  index like `./redis`. Never use `../anything` or `./directory/file`; use the owning package export
  or configured alias instead.
- Represent a zero-argument workflow as an `Effect.gen` value, never a zero-argument `Effect.fn`.
  Use a named `Effect.fn` for parameterized operations; return a single Effect directly from it
  when no sequencing is needed.
- Acquire services inside the effect that owns the operation. Prefer, in order: an `Effect.gen`
  value that yields its services first; a parameterized `Effect.fn` that yields its services first;
  and only at a proven adapter boundary, such as middleware, an `Effect.fn` that receives a service
  as an argument. Treat the third shape as exceptional and justify it from the external contract.
- Define `Effect.Service` options inline at the class declaration. The `effect` or `scoped` program,
  dependencies, and accessors must be visible there; do not feed the options object with a detached
  `make…Service()` Effect. Extract ordinary helpers for commands and adapters instead.
- Acquire services first, leave a blank line, then run effects. Do not hide `Effect.provide` inside
  business functions.
- Prefer `Array`, `HashMap`, `HashSet`, `Match`, `Option`, and `pipe` from `effect` over mutable
  accumulators, native mutation, and branching ladders.
- Use `Array.ensure` for one-or-many normalization instead of `Array.isArray(value) ? value :
  [value]`. Decode unknown or untrusted shapes with Schema instead of layering `typeof`, property
  existence, and array checks; use Schema transformations when normalization belongs to the
  boundary contract.
- Use Effect and Effect Platform services for platform work and ambient capabilities:
  `FileSystem.FileSystem`, `Clock`, `Config`, and the appropriate HTTP client. Do not read files,
  time, environment, or network state ad hoc.
- Scope resources with `Effect.acquireRelease`, `Effect.acquireUseRelease`, `Effect.scoped`, and
  `Scope`. Finalizers must run on success, failure, and interruption.
- Use `Schema.TaggedError` for project errors. Public and domain boundaries expose direct semantic
  leaf errors; operation-specific infrastructure services may expose a wrapper whose `cause` is a
  closed union of integration failures.
- Handle expected failures with `catchTag` or `catchTags`. Preserve defects unless the current
  boundary explicitly owns defect sanitization.
- Retry only classified transient failures with a bounded, jittered `Schedule`. Customer-facing
  reads may have a bounded default; create, update, and upload operations get one attempt unless an
  Effect caller explicitly composes a retry.
- Use structured `Effect.log*`, span annotations, and safe identifiers. Never log secrets, tokens,
  document bodies, signed URLs, or binary payloads.
- Load `product-analytics` for user-observable outcomes. Capture backend-owned outcomes inside
  Effect at the authoritative post-commit boundary and keep analytics delivery non-blocking.

## Services and layers

Choose the abstraction by ownership:

- Use `Effect.Service` when the class owns a canonical constructor or default layer and benefits
  from declared dependencies.
- Keep all `Effect.Service` options inline so lifecycle and dependencies remain readable at the
  declaration site.
- Use `Context.Tag` for a capability contract supplied by a caller, request middleware, platform
  runtime, test fixture, or public SDK boundary.
- Put dependencies on an `Effect.Service` only when they are intrinsic to that service's canonical
  live implementation. Wire environment-specific alternatives at a composition root.
- Compose sibling layers with `Layer.mergeAll`; use `Layer.provide` or `Layer.provideMerge`
  intentionally and keep the dependency graph readable.
- Define one-use `RpcGroup.toLayer` handlers directly in the object returned by the layer. Extract a
  separate Effect only when it is reused independently or represents a real domain operation; do
  not create a one-to-one handler alias.

Read [services-and-layers.md](references/services-and-layers.md) before adding or restructuring a
service.

## Functions and data flow

```ts
import { Array, Effect, Option, pipe } from "effect";

export const loadMembers = Effect.fn("members.load")(function* (ids: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  const members = yield* Effect.forEach(ids, (id) => db.member.findUnique({ where: { id } }), {
    concurrency: 8,
  });

  return pipe(members, Array.filterMap(Option.fromNullable));
});
```

- Use an `Options` object for three or more function arguments.
- Put shared service and domain object types in the nearest `types.ts`. A function-specific
  `Options` type may live immediately above a non-service function.
- Let TypeScript infer function return types. Write one only when inference fails or a specific
  public boundary requires it. Prefer changing the implementation over casting it into the desired
  return type.
- Use `Effect.if`, `Match`, and `Option.match` when they express the branch more directly.
- Use `Effect.when` to conditionally run one Effect instead of wrapping `yield*` in an imperative
  `if`.
- Convert nullable database output at the boundary. Do not ask the ORM to pretend a required value
  is non-null.
- Preserve meaningful ordering. Do not parallelize effects until transaction, causality, rate-limit,
  and side-effect ordering requirements are proven independent.
- At a Promise adapter boundary, when the repository runtime exposes a pipeable/data-last
  `runPromise`, keep the Effect as the readable pipeline and put the runtime call last:

```ts
await program.pipe(
  Effect.withSpan("operation"),
  runtime.runPromise,
);
```

Do not wrap that pipeline as `runtime.runPromise(program.pipe(...))`.

Read [effects-and-resources.md](references/effects-and-resources.md) for composition, retries,
resource safety, and Promise boundaries.

## Error boundaries

```ts
export class MemberNotFoundError extends Schema.TaggedError<MemberNotFoundError>()(
  "MemberNotFoundError",
  { memberId: Cuid2Schema, message: Schema.String },
) {}

const member = yield* repository.findMember(memberId).pipe(
  Effect.catchTag("PrismaConnectionError", () =>
    Effect.fail(new MemberLookupUnavailableError({ memberId, message: "Lookup unavailable" })),
  ),
);
```

- A public error describes what the caller can act on, not the implementation that happened to
  fail.
- Category unions group semantic leaves; they do not replace them with a generic envelope.
- Integration wrappers are appropriate only when callers handle the operation as one service
  failure and still need a closed, inspectable cause union.
- `catchAll` is acceptable only when the boundary intentionally owns every typed failure, such as
  final logging-and-ignore behavior. `mapError` is appropriate for a true whole-channel one-to-one
  transform, not tag inspection or `instanceof` branching.
- Unexpected validator throws, invariant violations, and programming errors remain defects unless
  an HTTP or process boundary must sanitize them.

Read [errors.md](references/errors.md) before defining or translating errors.

## Schemas and tests

- Import `Schema` from `effect`; do not add `@effect/schema`.
- Decode untrusted input with strict excess-property handling where the boundary owns a closed
  contract.
- Apply a one-use decoder inline, such as
  `Schema.decodeUnknownSync(MySchema)(value)`. Do not introduce a curry-only `decodeX` alias.
- Prefer schema-derived encoded and decoded types over parallel handwritten wire types.
- Give every tool parameter an explicit `description`, including nested struct fields, array items,
  union members, and record keys and values. `ai/tools/toolDescriptions.test.ts` fails on a missing
  description and on Effect's generated text such as "a string at most 256 character(s) long".
- `JSONSchema.make` follows a transformation to its encoded side, so an outer `Schema.annotations`
  over `Schema.Trim`, `Schema.NumberFromString`, or `Schema.optionalToOptional` never reaches the
  emitted schema. Annotate the property signature instead, with
  `Schema.propertySignature(X).annotations(...)` or `Schema.optional(X).annotations(...)`, and give
  an array item or union member a `jsonSchema` override that repeats the description.
- A schema ending in a bare `Schema.filter` drops its own annotations the same way. Add
  `jsonSchema: {}` beside the description so the refinement merges into the emitted schema.
- Test Effects with `@effect/vitest`, fixture layers, `Effect.exit`, and Effect equality conventions.
- Test registered RPC behavior through the group/layer, such as
  `RpcGroup.accessHandler("Operation")`, instead of exporting a detached implementation solely for
  tests.
- Test the error channel and interruption/resource behavior, not only successful values.

Read [schemas-and-testing.md](references/schemas-and-testing.md) for concrete patterns.

## Language service

The repository already pins and configures `@effect/language-service`. Do not install another
version or invent commands. Use workspace TypeScript and treat diagnostics about floating Effects,
leaked requirements, unnecessary generators, nested `provide`, invalid catches, and runtime calls
inside Effects as design feedback.

Read [language-service.md](references/language-service.md) before changing plugin configuration or
running its CLI.

tsgo inference traps that turn a whole call chain into `Effect<A, any, any>`:

- Never write `Effect.if(...)` inline inside an `Effect.all([...])` array. Assign it to a named
  `const` first, then pass the const. Inline, tsgo loses the error and requirement types, and the
  `any` spreads to every caller.
- When a data-first collection call (`Array.dedupeWith(self, f)`, `Array.flatMap(self, f)`) leaves
  the callback's parameters `unknown`, use the data-last form inside `pipe`.

## Review checklist

- Does Effect remain intact until an owned runtime boundary?
- Is the service abstraction chosen by lifecycle and ownership rather than habit?
- Are resources scoped and interruption-safe?
- Are public failures direct, semantic, serializable, and safe?
- Are catches exact and defects preserved?
- Are retries transient-only, bounded, jittered, and absent from default mutation paths?
- Could Effect collections, `Match`, or `Option` remove mutation or branching?
- Are platform IO, time, and config represented as services?
- Do focused tests cover failure, cleanup, interruption, and layer substitution?
- Do changed user outcomes have one privacy-safe analytics owner and a non-blocking capture test?
