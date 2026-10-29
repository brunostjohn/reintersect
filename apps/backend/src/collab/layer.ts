import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { Cause, Duration, Effect, Layer, Schedule } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { CollabAccessWatcher } from "#collab/auth/watcher";
import { CollabConnections } from "#collab/host/connections";
import { CollabStoryExtension } from "#collab/host/extension";
import { CollabHost, CollabRedisExtension } from "#collab/host/hocuspocus";
import { StoryIngress } from "#collab/host/ingress";
import { StoryCollabClientInProcessLive } from "#collab/inProcessClient";
import { StoryEditRecordError, StoryEditSink } from "#collab/owner/editSink";
import { StoryRoomHostLive } from "#collab/owner/roomHost";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryEditorRouter } from "#collab/ownership/editors";
import { StoryLease } from "#collab/ownership/lease";
import { StoryPresence } from "#collab/ownership/presence";
import { StoryOwnerRegistry } from "#collab/ownership/registry";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { StoryOwnerRouter, storyOwnerRpcHandlers } from "#collab/ownership/router";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryOwnerWatch } from "#collab/ownership/watch";

const ReplicaLive = Layer.mergeAll(
  ReplicaIdentity.Default,
  StoryCollabSchema.Default,
  CollabConnections.Default,
);

const ReplicaServicesLive = Layer.mergeAll(
  StoryLease.Default,
  StoryPresence.Default,
  ReplicaRpc.DefaultWithoutDependencies,
  StoryAccess.DefaultWithoutDependencies,
  CollabHost.DefaultWithoutDependencies.pipe(Layer.provide(CollabRedisExtension.Default)),
).pipe(Layer.provideMerge(ReplicaLive));

const StoryOwnersLive = StoryOwnerRouter.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(StoryOwnerRegistry.DefaultWithoutDependencies),
  Layer.provide(StoryRoomHostLive),
  Layer.provideMerge(ReplicaServicesLive),
);

const StoryOwnerRpcServeLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    const rpc = yield* ReplicaRpc;

    const handlers = yield* storyOwnerRpcHandlers;
    yield* rpc.serve(handlers).pipe(
      Effect.tapDefect((cause) =>
        Effect.logError("This replica couldn't serve story owner requests", {
          cause: Cause.pretty(cause),
        }),
      ),
      Effect.forkScoped,
    );
  }),
);

const CollabBackgroundLive = Layer.mergeAll(
  CollabStoryExtension.Default.pipe(Layer.provide(StoryIngress.Default)),
  CollabAccessWatcher.DefaultWithoutDependencies,
  StoryOwnerWatch.Default,
  StoryEditorRouter.Default,
  StoryOwnerRpcServeLive,
);

export const CollabCoreLive = CollabBackgroundLive.pipe(Layer.provideMerge(StoryOwnersLive));

const StoryOwnersDrainLive = Layer.scopedDiscard(
  Effect.gen(function* () {
    const registry = yield* StoryOwnerRegistry;

    yield* Effect.addFinalizer(() => registry.drain);
  }),
);

export const drainStoryOwnersFirst = <A, E, R>(serving: Layer.Layer<A, E, R>) =>
  StoryOwnersDrainLive.pipe(Layer.provide(serving));

const STORY_EDIT_RECORD_ATTEMPTS = 3;

const STORY_EDIT_RECORD_RETRY = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(STORY_EDIT_RECORD_ATTEMPTS - 1)),
);

export const StoryEditSinkLive = Layer.effect(
  StoryEditSink,
  Effect.map(StoryScheduling, (scheduling) =>
    StoryEditSink.of({
      record: (session) => {
        const failed = () =>
          Effect.fail(
            new StoryEditRecordError({ storyId: session.storyId, blockId: session.blockId }),
          );

        return scheduling
          .requestEditRecord(session)
          .pipe(
            Effect.retry(STORY_EDIT_RECORD_RETRY),
            Effect.catchTags({ AddJobError: failed, GetQueueError: failed }),
          );
      },
      requestSearchSync: (storyId) => {
        const skipped = ({ _tag }: { readonly _tag: string }) =>
          Effect.logWarning("Couldn't request a story search sync after a flush", {
            storyId,
            error: _tag,
          });

        return scheduling
          .requestStorySearchSync(storyId)
          .pipe(Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }));
      },
    }),
  ),
);

export const CollabLive = StoryCollabClientInProcessLive.pipe(
  Layer.provideMerge(CollabCoreLive),
  Layer.provide(StoryEditSinkLive.pipe(Layer.provide(StoryScheduling.Default))),
);
