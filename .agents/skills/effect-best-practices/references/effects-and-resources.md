# Effects, Resources, and Concurrency

## Function shape

Use an `Effect.gen` value when an operation takes no arguments. Use a named `Effect.fn` when it
takes arguments:

```ts
const refreshDocumentCatalog = Effect.gen(function* () {
  const catalog = yield* DocumentCatalog;

  yield* catalog.refresh;
});

const decode = Effect.fn("documents.decode")((input: unknown) =>
  Schema.decodeUnknown(DocumentSchema)(input),
);

const persist = Effect.fn("documents.persist")(function* (input: unknown) {
  const db = yield* PrismaService;

  const document = yield* decode(input);
  return yield* db.document.create({ data: document });
});
```

Do not wrap a zero-input Effect in `Effect.fn(() => ...)`, and do not write a factory that merely
returns `Effect.gen`. The Effect value itself is reusable.

Acquire service dependencies inside the operation that owns them. Apply this order strictly:

1. `Effect.gen` yielding services first for zero-input workflows.
2. `Effect.fn` yielding services first for parameterized workflows.
3. `Effect.fn` accepting a service argument only when an external adapter contract, such as
   middleware construction, makes internal acquisition impossible or incorrect.

Passing services through ordinary business-function arguments exposes wiring, complicates callers,
and is almost never the right design. When a layer constructs a capability whose methods must have
an empty environment, acquire the dependency once in the layer effect and close over it.

Let TypeScript infer return types. Add an explicit return type only after inference actually fails
or when a deliberate public boundary requires a stable annotation. First try to remove recursion,
split the operation, or improve the data model; do not use a cast as the default way to silence the
error.

## Platform services

- Files and directories: `yield* FileSystem.FileSystem`.
- Time and sleeping: `Clock`, `Effect.sleep`, and `Duration`.
- Configuration: `Config` with validation and redaction.
- HTTP: the appropriate Effect Platform HTTP client.
- Concurrency: `Effect.forEach`, `Effect.all`, `Stream`, `Queue`, `Semaphore`, and `Fiber`.

Wrap third-party synchronous throws with `Effect.try` and Promise APIs with `Effect.tryPromise`.
Keep the adapter narrow and translate its failure immediately. Use `Effect.promise` only for a
proven non-rejecting Promise boundary such as a cleanup method whose contract cannot fail.

## Resource lifecycle

Use `Effect.acquireRelease` when a resource must live in the ambient scope and
`Effect.acquireUseRelease` for one operation:

```ts
const worker = Effect.acquireRelease(
  makeWorker,
  (handle) => closeWorker(handle).pipe(Effect.orDie),
);

const program = Effect.scoped(
  Effect.gen(function* () {
    const handle = yield* worker;
    return yield* consume(handle);
  }),
);
```

Finalizers must be safe under partial acquisition and interruption. Do not rely on a success-path
`finally` in Promise code for Effect-owned resources.

## Retries and timeouts

Build schedules from explicit bounds and jitter:

```ts
const retrySchedule = Schedule.exponential("250 millis").pipe(
  Schedule.intersect(Schedule.recurWhile(isTransient)),
  Schedule.intersect(Schedule.recurs(2)),
  Schedule.jittered,
);

const result = yield* request.pipe(
  Effect.retry(retrySchedule),
  Effect.timeout("10 seconds"),
);
```

- Restrict retries to errors known to be transient; refine the schedule or error channel first.
- A timeout alone can bound total time, but the retry-count or elapsed bound should still be obvious
  from the policy.
- Do not implement retry loops with counters, recursive Promises, or manual sleeps.
- Do not stack service retries, job retries, and transport retries without an explicit attempt
  budget.
- Public SDK create, update, and upload operations are single-attempt by default. An Effect caller
  can compose a retry when its own semantics make that safe.

## Collections and branching

Prefer immutable, pipeable operations:

```ts
const ordered = pipe(
  grouped.entries(),
  Array.sort(Order.mapInput(Order.string, ([key]) => key)),
  Array.map(([key, values]) => ({ key, values })),
);
```

Use `Effect.forEach` or `Effect.all` for effectful traversal. Set concurrency only after proving
operations independent. Use `Match` for closed discriminated branches and `Option` for ordinary
absence. Avoid nested mutable loops, `.forEach` side effects, and accumulator mutation.

## Runtime boundaries

Valid runtime boundaries include app startup, a BullMQ/Better Auth callback, an Effect Platform
server adapter, and the SDK's Promise client. Keep `ManagedRuntime` ownership explicit and close it.
Inside Effect services, yielding another Effect is the default; do not call `runPromise` to escape
and then re-enter Effect.
