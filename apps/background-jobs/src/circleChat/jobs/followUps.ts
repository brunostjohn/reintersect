import type { PlacementFollowUps } from "#circleChat/types";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { scheduleAppMessageFiled } from "#apps/events/structureHooks";
import { steerRunsForFiling } from "#circleChat/runSteer/schedule";
import { scheduleChatBurstNotifications } from "#notifications/circleChat/burst";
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
    ],
    { concurrency: "unbounded", discard: true },
  );
});
