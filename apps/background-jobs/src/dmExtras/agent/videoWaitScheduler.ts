import { Duration, Effect, Layer } from "effect";
import { DM_EXTRAS_JOB_OPTIONS } from "#dmExtras/constants";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  DM_AGENT_VIDEO_WAIT_JOB_ID,
  DmAgentVideoWaitScheduling,
  dmAgentVideoWaitKey,
  type ScheduleDmAgentVideoWaitOptions,
} from "./videoWaitTypes.ts";

export const DmAgentVideoWaitSchedulerLive = Layer.effect(
  DmAgentVideoWaitScheduling,
  Effect.map(BackgroundJobs, (schedule) => ({
    scheduleVideoWait: Effect.fn("dmExtras.agent.scheduleVideoWait")(function* ({
      payload,
      delay,
    }: ScheduleDmAgentVideoWaitOptions) {
      yield* Effect.annotateCurrentSpan({
        "dm_agent.turn_id": payload.turnId,
        "dm_agent.video_wait_attempt": payload.attempt,
        "file.id": payload.assetId,
      });

      yield* schedule(DM_AGENT_VIDEO_WAIT_JOB_ID, {
        payload,
        ...DM_EXTRAS_JOB_OPTIONS,
        delay: Duration.toMillis(delay),
        idempotencyKey: dmAgentVideoWaitKey(payload),
      });
    }),
  })),
);
