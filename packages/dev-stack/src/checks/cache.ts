import type { CheckSelection } from "#checks/types";
import { Array, Console, Duration, Effect, Option, Schema } from "effect";
import { hasRemoteArtifact, readRemoteCache } from "#checks/remoteCache";
import { checkRunGroups, turboRunArgs } from "#checks/runner";
import { readCommand } from "#process";

export const MAX_CACHED_SHARDS_PER_RUNNER = 4;

const TurboDryRun = Schema.parseJson(
  Schema.Struct({
    tasks: Schema.Array(
      Schema.Struct({
        task: Schema.String,
        package: Schema.String,
        hash: Schema.String.pipe(Schema.pattern(/^[0-9a-f]{16}$/)),
        cache: Schema.Struct({ status: Schema.Literal("HIT", "MISS") }),
      }),
    ),
  }),
);

interface CachedShardsOptions {
  readonly cwd: string;
  readonly selection: CheckSelection;
  readonly shardCount: number;
}

export const cachedShards = Effect.fn("checks.cachedShards")(function* (
  options: CachedShardsOptions,
) {
  const remote = yield* readRemoteCache(options.cwd).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SystemError: () => Effect.succeed(Option.none()),
      BadArgument: () => Effect.succeed(Option.none()),
      ParseError: () => Effect.succeed(Option.none()),
    }),
  );
  const probe = (index: number) =>
    Effect.gen(function* () {
      const groups = checkRunGroups({
        selection: options.selection,
        task: "test:ci",
        relatedTask: "test:changed:ci",
        tests: true,
        shard: Option.some({ index, count: options.shardCount }),
      });
      const hits = yield* Effect.forEach(groups, (group) =>
        readCommand({
          command: "pnpm",
          args: turboRunArgs({
            task: group.task,
            serial: true,
            dryRun: true,
            projects: group.projects.map((project) => project.name),
            inputs: group.inputs,
          }),
          cwd: options.cwd,
        }).pipe(
          Effect.flatMap(Schema.decodeUnknown(TurboDryRun)),
          Effect.flatMap(({ tasks }) =>
            Effect.forEach(
              group.projects,
              (project) => {
                const task = tasks.find(
                  (candidate) =>
                    candidate.task === group.task && candidate.package === project.name,
                );
                if (!task) return Effect.succeed(false);
                const { hash, cache } = task;
                return cache.status === "HIT"
                  ? Effect.succeed(true)
                  : Option.match(remote, {
                      onNone: () => Effect.succeed(false),
                      onSome: (remoteCache) =>
                        hasRemoteArtifact({ cache: remoteCache, hash }).pipe(
                          Effect.timeout(Duration.seconds(10)),
                        ),
                    });
              },
              { concurrency: 4 },
            ),
          ),
        ),
      );
      return (
        groups.length === 0 ||
        (hits.every((group) => group.length > 0) && hits.flat().every(Boolean))
      );
    });
  return yield* Effect.forEach(Array.range(1, options.shardCount), probe, { concurrency: 2 }).pipe(
    Effect.timeout(Duration.minutes(3)),
    Effect.map(Option.some),
    Effect.catchTags({
      StackCommandError: () => Effect.succeed(Option.none()),
      ParseError: () => Effect.succeed(Option.none()),
      RequestError: () => Effect.succeed(Option.none()),
      ResponseError: () => Effect.succeed(Option.none()),
      TimeoutException: () => Effect.succeed(Option.none()),
    }),
    Effect.tap((result) =>
      Console.error(
        Option.match(result, {
          onNone: () => "Cache probe unavailable; keeping one runner per shard",
          onSome: (hits) =>
            `Cache probe: ${hits.filter(Boolean).length}/${hits.length} fully cached test shards`,
        }),
      ),
    ),
  );
});

export const packRunners = (cached: readonly boolean[]) => {
  const shards = cached.map((hit, index) => ({ hit, index: index + 1 }));
  return [
    ...shards.filter(({ hit }) => !hit).map(({ index }) => [index]),
    ...Array.chunksOf(
      shards.filter(({ hit }) => hit).map(({ index }) => index),
      MAX_CACHED_SHARDS_PER_RUNNER,
    ),
  ];
};
