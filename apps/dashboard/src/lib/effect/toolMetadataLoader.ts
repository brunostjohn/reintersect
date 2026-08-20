import type { ToolMeta } from "@reintersect/backend/schema";
import { Deferred, Duration, Effect, HashMap, Option, Queue, Schema } from "effect";
import { ModelRPCClient } from "$lib/effect/rpc";

const BATCH_WINDOW = Duration.millis(4);
const MAX_BATCH_SIZE = 64;

type ToolMetaFailure = Effect.Effect.Error<ReturnType<ModelRPCClient["GetToolMetas"]>>;

export class ToolMetaNotFound extends Schema.TaggedError<ToolMetaNotFound>()("ToolMetaNotFound", {
  toolId: Schema.String,
}) {}

type ToolMetaError = ToolMetaFailure | ToolMetaNotFound;

interface PendingToolMeta {
  readonly toolId: string;
  readonly deferred: Deferred.Deferred<ToolMeta, ToolMetaError>;
}

export class ToolMetadataLoader extends Effect.Service<ToolMetadataLoader>()(
  "@reintersect/dashboard/effect/ToolMetadataLoader",
  {
    scoped: Effect.gen(function* () {
      const client = yield* ModelRPCClient;
      const pending = yield* Queue.unbounded<PendingToolMeta>();

      const settleBatch = Effect.fn("composio.settleToolMetadataBatch")(function* (
        batch: readonly PendingToolMeta[],
      ) {
        yield* client.GetToolMetas({ toolIds: batch.map(({ toolId }) => toolId) }).pipe(
          Effect.matchEffect({
            onFailure: (error) =>
              Effect.forEach(batch, ({ deferred }) => Deferred.fail(deferred, error), {
                discard: true,
              }),
            onSuccess: (metas) => {
              const bySlug = HashMap.fromIterable(metas.map((meta) => [meta.slug, meta] as const));

              return Effect.forEach(
                batch,
                ({ toolId, deferred }) =>
                  HashMap.get(bySlug, toolId).pipe(
                    Option.match({
                      onNone: () => Deferred.fail(deferred, new ToolMetaNotFound({ toolId })),
                      onSome: (meta) => Deferred.succeed(deferred, meta),
                    }),
                  ),
                { discard: true },
              );
            },
          }),
        );
      });

      yield* Effect.forever(
        Queue.take(pending).pipe(
          Effect.flatMap((first) =>
            Effect.sleep(BATCH_WINDOW).pipe(
              Effect.andThen(Queue.takeUpTo(pending, MAX_BATCH_SIZE - 1)),
              Effect.map((rest) => [first, ...rest]),
            ),
          ),
          Effect.flatMap(settleBatch),
        ),
      ).pipe(Effect.forkScoped);

      return {
        load: Effect.fn("composio.loadToolMetadata")(function* (toolId: string) {
          const deferred = yield* Deferred.make<ToolMeta, ToolMetaError>();

          yield* Queue.offer(pending, { toolId, deferred });

          return yield* Deferred.await(deferred);
        }),
      };
    }),
    dependencies: [ModelRPCClient.Default],
  },
) {}
