import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { WarmAccountPayload } from "./types";
import { Context } from "effect";

export interface WarmupSchedulingService {
  readonly scheduleWarmAccount: (
    payload: WarmAccountPayload,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class WarmupScheduling extends Context.Tag("@reintersect/background-jobs/WarmupScheduling")<
  WarmupScheduling,
  WarmupSchedulingService
>() {}
