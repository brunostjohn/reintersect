# Error Boundaries

## Project error model

Use `Schema.TaggedError` for Reintersect errors. Choose the shape by boundary.

### Public and domain boundaries

Expose direct semantic leaves with safe, serializable fields:

```ts
export class ReintersectDocumentUnsafeLinkError extends Schema.TaggedError<
  ReintersectDocumentUnsafeLinkError
>()("ReintersectDocumentUnsafeLinkError", {
  href: Schema.String,
  message: Schema.String,
  path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
}) {}
```

Group leaves with `Schema.Union` for decoding and category handling. Do not replace actionable
leaves with a generic public wrapper. Never expose raw exceptions, validators, requests, secrets,
blobs, bytes, or database records.

### Integration services

An operation-specific wrapper is acceptable when its callers handle the integration as one failure
and the cause remains a closed schema union:

```ts
export const RedisCause = Schema.Union(RedisGetCause, RedisSetCause);

export class RedisError extends Schema.TaggedError<RedisError>()("RedisError", {
  cause: RedisCause,
}) {}
```

Keep this pattern inside infrastructure packages. Translate it into direct semantic errors when it
crosses an API, SDK, RPC, or domain boundary.

## Handling expected failures

Use exact tags for selective recovery or translation:

```ts
effect.pipe(
  Effect.catchTags({
    NotFoundError: (error) => Effect.fail(toDomainNotFound(error)),
    RateLimitError: (error) => Effect.fail(toServiceBusy(error)),
  }),
);
```

Rules:

- Use `catchTag`/`catchTags` when behavior depends on a tag.
- Use `mapError` only when every typed failure receives the same one-to-one transformation. Do not
  switch on `_tag` or use `instanceof` inside `mapError`.
- Use `catchAll` only when the current boundary intentionally owns the complete typed error union.
  Valid examples include process-boundary sanitization and explicitly named log-and-ignore
  behavior for non-critical side effects.
- Prefer `tapError`, `tapErrorTag`, or `Effect.onError` when observing a failure without changing
  it.
- Do not turn defects into modeled failures inside ordinary services. Sanitize defects only at a
  boundary that cannot expose internals, then preserve the original defect in private telemetry.

## Nullability and absence

Convert nullable infrastructure values immediately:

```ts
const member = yield* db.member.findUnique({ where: { id } }).pipe(
  Effect.andThen(Option.fromNullable),
  Effect.catchTag("NoSuchElementException", () =>
    Effect.fail(new MemberNotFoundError({ id, message: "Member not found" })),
  ),
);
```

Use an `Option` in internal data when absence is ordinary. Translate absence into a semantic tagged
error when the operation requires a value.

## Error tests

- Assert the exact tag and semantic payload.
- Verify schema encode/decode round trips for wire errors.
- Verify no sensitive or arbitrary payload is serialized.
- Use `Effect.exit` and Effect equality conventions for Effect-native errors.
- Verify unexpected defects still reject Promise result wrappers instead of masquerading as an
  expected failure.
