# Services and Layers

## Choose by ownership

`Effect.Service` and `Context.Tag` solve different ownership problems. Neither is universally
preferred.

Use `Effect.Service` when the type owns a canonical construction recipe:

```ts
export class AnalyticsService extends Effect.Service<AnalyticsService>()(
  "@reintersect/effect/AnalyticsService",
  {
    dependencies: [PosthogService.Default],
    effect: Effect.gen(function* () {
      const posthog = yield* PosthogService;

      return {
        capture: Effect.fn("analytics.capture")((event: AnalyticsEvent) =>
          posthog.capture(event),
        ),
      };
    }),
  },
) {}
```

The full options object belongs inline in the class declaration. Never replace `effect:` or
`scoped:` with `makeAnalyticsService()` or another detached Effect factory. Small helpers may build
clients, commands, or method groups, but the class must visibly own construction, dependencies,
accessors, and lifecycle.

Use `Context.Tag` when the class is a capability contract whose implementation belongs elsewhere:

```ts
export class CurrentPrincipal extends Context.Tag("@reintersect/api/CurrentPrincipal")<
  CurrentPrincipal,
  ReintersectApiPrincipal
>() {}
```

Typical tags are request principals, transaction handles, public SDK capabilities, platform-owned
objects, and test controls.

When a service owns a resource for the lifetime of its layer, construct it with `scoped` (or use
`Layer.scoped` for a tag) and register cleanup in the same scope:

```ts
export class StorageClient extends Effect.Service<StorageClient>()("StorageClient", {
  scoped: Effect.gen(function* () {
    const client = yield* makeStorageClient;

    yield* Effect.addFinalizer(() => closeStorageClient(client).pipe(Effect.ignore));

    return { get: Effect.fn("storage.get")((key: string) => client.get(key)) };
  }),
}) {}
```

Do not acquire a long-lived client in `effect:` and hope a process-level callback eventually closes
it. The layer scope owns both acquisition and finalization.

## Dependency placement

- Put a dependency in `Effect.Service.dependencies` only when every canonical live construction
  requires that exact layer.
- Keep alternative infrastructure, app-specific configuration, and test replacements at the
  composition root.
- Do not call `Effect.provide` repeatedly inside handlers or service methods. That hides lifecycle,
  defeats shared acquisition, and makes requirements hard to understand.
- Prefer a small number of named app layers over anonymous nested layer expressions.

```ts
const InfrastructureLive = Layer.mergeAll(PrismaLive, RedisLive, FileSystemLive);

const AppLive = Layer.mergeAll(AuthLive, PublicApiLive).pipe(
  Layer.provideMerge(InfrastructureLive),
);
```

Use `Layer.provide` when consuming a dependency and `Layer.provideMerge` when the provided services
must remain in the output. Check the inferred layer requirements instead of applying one by habit.

## Service implementation shape

- Acquire services at construction when methods share the dependency.
- Keep `Effect.Service` options inline; do not hide construction behind a `make…Service` Effect.
- Model a no-argument operation as an `Effect.gen` value and parameterized methods as named
  `Effect.fn` values.
- Prefer yielding dependencies inside an operation. Passing a service as a function argument is an
  exceptional adapter pattern, not ordinary dependency injection.
- Return the smallest stable capability object.
- Avoid attaching methods to callable functions with casts; prefer an explicit object unless an
  established public contract requires the callable shape.
- Keep option and service types in `types.ts`; avoid a giant service implementation file.
- Omit explicit return types unless inference fails or a deliberate public contract needs one.
- Use test layers that implement the same capability rather than branching on environment inside
  production methods.

## Accessors

Generated accessors can be useful for simple non-generic methods. They are not required. Avoid
`accessors: true` when methods are generic, overloaded, or when direct service acquisition makes
dependencies clearer. The language service reports accessor shapes that it cannot model safely.

## Layer tests

Test construction separately from behavior when lifecycle matters:

- acquisition succeeds with the required dependencies;
- finalizers run on success, failure, and interruption;
- a test layer can replace the live capability without additional branching;
- shared scoped resources are acquired once per provided layer scope.
