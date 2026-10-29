import type {
  MarkStoryDirtyRequest,
  RequestAgentRunRequest,
  RequestEvidencePurgeRequest,
  RequestMergeRequest,
  RequestRegateRequest,
  RequestStoryBriefRequest,
  RequestStoryWriteRequest,
} from "#mutations/server/stories/types";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { Context, Effect, Layer } from "effect";

export class StoryScheduler extends Context.Tag("@reintersect/backend/StoryScheduler")<
  StoryScheduler,
  {
    readonly markStoryDirty: (request: MarkStoryDirtyRequest) => Effect.Effect<void>;
    readonly requestStoryWrite: (request: RequestStoryWriteRequest) => Effect.Effect<void>;
    readonly requestAgentRun: (request: RequestAgentRunRequest) => Effect.Effect<void>;
    readonly requestMerge: (request: RequestMergeRequest) => Effect.Effect<void>;
    readonly requestEvidencePurge: (request: RequestEvidencePurgeRequest) => Effect.Effect<void>;
    readonly requestRegate: (request: RequestRegateRequest) => Effect.Effect<void>;
    readonly requestBrief: (request: RequestStoryBriefRequest) => Effect.Effect<void>;
    readonly requestSearchSync: (storyId: string) => Effect.Effect<void>;
  }
>() {}

const logScheduleFailure =
  (operation: string, ids: Readonly<Record<string, string>>) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't schedule story work", { operation, ...ids, error: _tag });

export const StorySchedulerLive = Layer.effect(
  StoryScheduler,
  Effect.map(StoryScheduling, (scheduling) => ({
    markStoryDirty: Effect.fn("stories.scheduler.markStoryDirty")(
      function* (request: MarkStoryDirtyRequest) {
        yield* scheduling.markStoryDirty(request);
      },
      (effect, { storyId }) => {
        const logged = logScheduleFailure("markStoryDirty", { storyId });

        return effect.pipe(
          Effect.catchTags({ RedisError: logged, AddJobError: logged, GetQueueError: logged }),
        );
      },
    ),
    requestStoryWrite: Effect.fn("stories.scheduler.requestStoryWrite")(
      function* (request: RequestStoryWriteRequest) {
        yield* scheduling.requestStoryWrite(request);
      },
      (effect, { storyId }) => {
        const logged = logScheduleFailure("requestStoryWrite", { storyId });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
    requestAgentRun: Effect.fn("stories.scheduler.requestAgentRun")(
      function* (request: RequestAgentRunRequest) {
        yield* scheduling.requestAgentRun(request);
      },
      (effect, { runId, action }) => {
        const logged = logScheduleFailure("requestAgentRun", { runId, action });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
    requestMerge: Effect.fn("stories.scheduler.requestMerge")(
      function* (request: RequestMergeRequest) {
        yield* scheduling.requestMerge(request);
      },
      (effect, { storyId, intoStoryId }) => {
        const logged = logScheduleFailure("requestMerge", { storyId, intoStoryId });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
    requestEvidencePurge: Effect.fn("stories.scheduler.requestEvidencePurge")(
      function* (request: RequestEvidencePurgeRequest) {
        yield* scheduling.requestEvidencePurge(request);
      },
      (effect, { organizationId, refs }) => {
        const logged = logScheduleFailure("requestEvidencePurge", {
          organizationId,
          refCount: String(refs.length),
        });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
    requestRegate: Effect.fn("stories.scheduler.requestRegate")(
      function* (request: RequestRegateRequest) {
        yield* scheduling.requestRegate(request);
      },
      (effect, { organizationId, scope }) => {
        const logged = logScheduleFailure("requestRegate", { organizationId, scope: scope._tag });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
    requestBrief: Effect.fn("stories.scheduler.requestBrief")(
      function* (request: RequestStoryBriefRequest) {
        yield* scheduling.requestBrief(request);
      },
      (effect, { organizationId }) => {
        const logged = logScheduleFailure("requestBrief", { organizationId });

        return effect.pipe(
          Effect.catchTags({ RedisError: logged, AddJobError: logged, GetQueueError: logged }),
        );
      },
    ),
    requestSearchSync: Effect.fn("stories.scheduler.requestSearchSync")(
      function* (storyId: string) {
        yield* scheduling.requestStorySearchSync(storyId);
      },
      (effect, storyId) => {
        const logged = logScheduleFailure("requestSearchSync", { storyId });

        return effect.pipe(Effect.catchTags({ AddJobError: logged, GetQueueError: logged }));
      },
    ),
  })),
);
