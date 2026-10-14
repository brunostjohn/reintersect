import type { CirclePass, PassStep } from "./types.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Effect } from "effect";
import { abandonPlacementPass } from "#circleChat/place/abandon";
import { runPlacementPass } from "#circleChat/place/run";
import { advanceSmalltalkMemoryWindow } from "#circleChat/smalltalk/window";
import { schedulePlacementFollowUps } from "./followUps.ts";
import { releaseWindow, runCirclePass } from "./pass.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  circlePassKey,
  jobRequestKey,
  PLACE_JOB,
  PLACE_WINDOW,
  placeWindowKey,
} from "./windows.ts";

export const placeRequestKey = (payload: CirclePass) =>
  jobRequestKey(PLACE_JOB, circlePassKey(payload));

export const runPlaceJob = Effect.fn("circleChat.jobs.place")(function* (payload: CirclePass) {
  const scheduling = yield* StructuringScheduling;

  const { teamId } = payload;
  const requestKey = placeRequestKey(payload);

  yield* runCirclePass({
    payload,
    requestKey,
    window: { key: placeWindowKey(teamId), timing: PLACE_WINDOW },
    enqueue: scheduling.place,
    step: Effect.gen(function* () {
      const result = yield* runPlacementPass({ teamId, requestKey, pass: "place" });

      if (result._tag === "Busy") return result;

      yield* schedulePlacementFollowUps({ teamId, requestKey, followUps: result.followUps });

      const nowMs = yield* Clock.currentTimeMillis;

      yield* advanceSmalltalkMemoryWindow({
        teamId,
        entryId: createUlid(nowMs),
        occurredAt: nowMs,
      }).pipe(
        Effect.when(
          () => result._tag === "Placed" && Array.isNonEmptyReadonlyArray(result.appliedIds),
        ),
      );

      return { _tag: "Done", more: result.followUps.continuePlacement } satisfies PassStep;
    }),
  });
});

export const abandonPlaceJob = Effect.fn("circleChat.jobs.place.abandon")(function* (
  payload: CirclePass,
) {
  yield* abandonPlacementPass({
    teamId: payload.teamId,
    requestKey: placeRequestKey(payload),
    pass: "place",
  });
  yield* releaseWindow({
    key: placeWindowKey(payload.teamId),
    deadlineAt: payload.deadlineAt,
  }).pipe(Effect.when(() => payload.more === 0));
});
