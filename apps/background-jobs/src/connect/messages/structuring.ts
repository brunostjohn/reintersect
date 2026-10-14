import { Effect, Option } from "effect";
import { ChatMirrorHooks } from "#connect/messages/types";

export interface ScheduleInboundStructuringOptions {
  readonly teamId: string;
  readonly postId: string | null;
  readonly entryId: string;
  readonly createdAt: Date;
}

export const scheduleInboundStructuring = Effect.fn("connect.messages.scheduleStructuring")(
  function* ({ teamId, postId, entryId, createdAt }: ScheduleInboundStructuringOptions) {
    const hooks = yield* Effect.serviceOption(ChatMirrorHooks);

    const scheduling = Option.flatMap(hooks, (found) => found.scheduling);
    const window = {
      teamId,
      activity: { id: entryId, occurredAt: createdAt.getTime() },
      restartKey: Option.none<string>(),
    };

    yield* Effect.transposeMapOption(scheduling, (service) =>
      Option.match(Option.fromNullable(postId), {
        onNone: () =>
          Effect.all([service.advancePlace(window), service.advanceSmalltalk(window)], {
            discard: true,
          }),
        onSome: (filed) => service.advanceCards({ ...window, postIds: [filed] }),
      }),
    );
  },
  (effect, { teamId }) =>
    effect.pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logWarning("Failed to schedule structuring for a mirrored message", {
            cause,
            teamId,
          }),
        GetQueueError: (cause) =>
          Effect.logWarning("Failed to schedule structuring for a mirrored message", {
            cause,
            teamId,
          }),
        RedisError: (cause) =>
          Effect.logWarning("Failed to schedule structuring for a mirrored message", {
            cause,
            teamId,
          }),
      }),
    ),
);
