import { Array, Clock, Deferred, Effect, HashMap, HashSet } from "effect";

export interface SetupDagNode<E = never, R = never> {
  readonly id: string;
  readonly dependencies: ReadonlyArray<string>;
  readonly run: Effect.Effect<void, E, R>;
  readonly resource?: "docker-pull";
}

const hasCycle = <E, R>(pending: ReadonlyArray<SetupDagNode<E, R>>): boolean => {
  if (pending.length === 0) return false;

  const remaining = HashSet.fromIterable(Array.map(pending, ({ id }) => id));
  const blocked = Array.filter(pending, ({ dependencies }) =>
    Array.some(dependencies, (dependency) => HashSet.has(remaining, dependency)),
  );

  return blocked.length === pending.length || hasCycle(blocked);
};

export const executeSetupDag = Effect.fn("codingSetupDag.execute")(function* <E = never, R = never>(
  nodes: ReadonlyArray<SetupDagNode<E, R>>,
) {
  const ids = HashSet.fromIterable(Array.map(nodes, ({ id }) => id));

  if (HashSet.size(ids) !== nodes.length) {
    return yield* Effect.dieMessage("Coding setup DAG contains duplicate node IDs.");
  }
  if (
    Array.some(nodes, ({ dependencies }) => Array.some(dependencies, (id) => !HashSet.has(ids, id)))
  ) {
    return yield* Effect.dieMessage("Coding setup DAG references an unknown dependency.");
  }
  if (hasCycle(nodes)) {
    return yield* Effect.dieMessage("Coding setup DAG contains a cycle.");
  }

  const semaphore = yield* Effect.makeSemaphore(4);
  const imageSemaphore = yield* Effect.makeSemaphore(2);

  const completions = yield* Effect.forEach(nodes, ({ id }) =>
    Deferred.make<void>().pipe(Effect.map((completion) => [id, completion] as const)),
  ).pipe(Effect.map(HashMap.fromIterable));

  yield* Effect.forEach(
    nodes,
    (node) =>
      Effect.gen(function* () {
        const waitingAt = yield* Clock.currentTimeMillis;
        yield* Effect.forEach(
          node.dependencies,
          (id) => Deferred.await(HashMap.unsafeGet(completions, id)),
          { discard: true },
        );
        const readyAt = yield* Clock.currentTimeMillis;
        const execute = Effect.gen(function* () {
          const startedAt = yield* Clock.currentTimeMillis;
          yield* Effect.annotateCurrentSpan({
            dependencyWaitMilliseconds: readyAt - waitingAt,
            capacityWaitMilliseconds: startedAt - readyAt,
          });
          yield* node.run.pipe(
            Effect.ensuring(
              Clock.currentTimeMillis.pipe(
                Effect.flatMap((finishedAt) =>
                  Effect.annotateCurrentSpan("executionMilliseconds", finishedAt - startedAt),
                ),
              ),
            ),
          );
        }).pipe(
          Effect.withSpan("codingSetupDag.node", { attributes: { setupNode: node.id } }),
          semaphore.withPermits(1),
        );

        yield* node.resource === "docker-pull" ? imageSemaphore.withPermits(1)(execute) : execute;
        yield* Deferred.succeed(HashMap.unsafeGet(completions, node.id), undefined);
      }),
    { concurrency: "unbounded", discard: true },
  );
});
