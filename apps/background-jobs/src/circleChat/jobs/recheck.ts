import type { Recheck } from "./types.ts";
import { Effect } from "effect";
import { abandonPlacementPass } from "#circleChat/place/abandon";
import { runPlacementPass } from "#circleChat/place/run";
import { schedulePlacementFollowUps } from "./followUps.ts";
import { retryWhenBusy } from "./pass.ts";
import { StructuringScheduling } from "./scheduling.ts";
import { jobRequestKey, RECHECK_JOB, recheckKey } from "./windows.ts";

export const recheckRequestKey = (payload: Recheck) =>
  jobRequestKey(RECHECK_JOB, recheckKey(payload));

export const runRecheckJob = Effect.fn("circleChat.jobs.recheck")(function* (payload: Recheck) {
  const scheduling = yield* StructuringScheduling;

  const { teamId, messageIds, wait } = payload;
  const requestKey = recheckRequestKey(payload);
  const result = yield* runPlacementPass({
    teamId,
    requestKey,
    pass: "recheck",
    targetIds: messageIds,
  });

  if (result._tag === "Busy") {
    yield* retryWhenBusy({
      wait,
      requestKey,
      retry: (delayMs) => scheduling.recheck({ payload: { ...payload, wait: wait + 1 }, delayMs }),
    });

    return;
  }

  yield* schedulePlacementFollowUps({ teamId, requestKey, followUps: result.followUps });
});

export const abandonRecheckJob = (payload: Recheck) =>
  abandonPlacementPass({
    teamId: payload.teamId,
    requestKey: recheckRequestKey(payload),
    pass: "recheck",
    targetIds: payload.messageIds,
  });
