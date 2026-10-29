import type { StoryOpWritten } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Effect, HashMap, Match, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import { storyPassGate } from "#stories/write/simulate";

const overriddenBlockIds = (op: StoryOp) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      ReviseBlock: ({ blockId, overridesHuman }) =>
        Option.liftPredicate<ReadonlyArray<string>>([blockId], () => overridesHuman),
      FoldHistory: ({ blockIds, overridesHuman }) =>
        Option.liftPredicate(blockIds, () => overridesHuman),
      DeleteBlock: ({ blockId, overridesHuman }) =>
        Option.liftPredicate<ReadonlyArray<string>>([blockId], () => overridesHuman),
    }),
    Match.orElse(() => Option.none<ReadonlyArray<string>>()),
  );

interface NotifyOverriddenEditorsOptions {
  readonly ctx: StoryPassContext;
  readonly revisionId: string;
  readonly written: ReadonlyArray<StoryOpWritten>;
}

export const notifyOverriddenEditors = Effect.fn("stories.edits.notifyOverriddenEditors")(
  function* ({ ctx, revisionId, written }: NotifyOverriddenEditorsOptions) {
    const notify = yield* Notifications;
    const nowMs = yield* Clock.currentTimeMillis;

    const passGate = storyPassGate(ctx.pass);
    const gates = HashMap.fromIterable(
      Array.map(ctx.blocks, ({ blockId, gate }) => [blockId, gate] as const),
    );
    const overrides = Array.filterMap(written, ({ index, op }) =>
      Option.map(overriddenBlockIds(op), (blockIds) => ({ index, blockIds })),
    );

    yield* Effect.annotateCurrentSpan("story.write.overrides", overrides.length);
    yield* Effect.forEach(
      overrides,
      ({ index, blockIds }) =>
        notify("story-agent-updated-your-text", {
          payload: {
            storyId: ctx.storyId,
            revisionId,
            activityId: createUlid(nowMs),
            blocks: Array.map(blockIds, (blockId) => ({
              blockId,
              gate: Option.getOrElse(HashMap.get(gates, blockId), () => passGate),
            })),
          },
          idempotencyKey: `${revisionId}-${index}`,
        }).pipe(
          Effect.catchTag("AddNotificationError", () =>
            Effect.logWarning("Couldn't tell people the writer updated their text", {
              storyId: ctx.storyId,
              revisionId,
            }),
          ),
        ),
      { discard: true },
    );
  },
);
