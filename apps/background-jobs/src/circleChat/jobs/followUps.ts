import type { PlacementFollowUps } from "#circleChat/types";
import { createUlid } from "@reintersect/database/ulid";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { scheduleAppMessageFiled } from "#apps/events/structureHooks";
import { steerRunsForFiling } from "#circleChat/runSteer/schedule";
import { scheduleChatBurstNotifications } from "#notifications/circleChat/burst";
import { wakeAmbientForPlacedMemos } from "#voiceMemos/proactive";
import { StructuringScheduling } from "./scheduling.ts";

export interface SchedulePlacementFollowUpsOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly followUps: PlacementFollowUps;
}

export const schedulePlacementFollowUps = Effect.fn("circleChat.jobs.followUps")(function* ({
  teamId,
  requestKey,
  followUps,
}: SchedulePlacementFollowUpsOptions) {
  const scheduling = yield* StructuringScheduling;

  const nowMs = yield* Clock.currentTimeMillis;
  const firstFiledIds = Array.flatMap(followUps.burstNotifications, ({ messageIds }) => messageIds);
  const newlyFiledIds = Array.filterMap(followUps.filed, ({ messageId, fromPostId, toPostId }) =>
    Option.liftPredicate(messageId, () => fromPostId === null && toPostId !== null),
  );

  yield* Effect.all(
    [
      scheduling.advanceCards({
        teamId,
        postIds: followUps.cardRefresh,
        activity: { id: createUlid(nowMs), occurredAt: nowMs },
        restartKey: Option.none(),
      }),
      Effect.transposeMapOption(followUps.recheck, ({ messageIds, delay }) =>
        scheduling.recheck({
          payload: { teamId, placeRequestKey: requestKey, messageIds, wait: 0 },
          delayMs: Duration.toMillis(delay),
        }),
      ),
      scheduling.bindConversations(followUps.cardRefresh),
      scheduling.extractConversations(followUps.memoryExtraction),
      scheduling.syncMessages(followUps.searchSync),
      scheduling
        .advancePromises({ teamId, activity: { id: createUlid(nowMs), occurredAt: nowMs } })
        .pipe(Effect.when(() => followUps.promises)),
      scheduleChatBurstNotifications({ teamId, messageIds: firstFiledIds }).pipe(
        Effect.when(() => Array.isNonEmptyReadonlyArray(firstFiledIds)),
      ),
      scheduleAppMessageFiled({
        key: requestKey,
        payload: { teamId, filing: "machine", changes: followUps.filed },
      }),
      steerRunsForFiling({
        filed: followUps.filed,
        activity: { id: createUlid(nowMs), occurredAt: nowMs },
      }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(followUps.filed))),
      wakeAmbientForPlacedMemos({ teamId, messageIds: newlyFiledIds }).pipe(
        logAndIgnoreFailure({
          label: "Couldn't wake the ambient pass for placed voice memos",
          context: { teamId },
        }),
      ),
    ],
    { concurrency: "unbounded", discard: true },
  );
});
