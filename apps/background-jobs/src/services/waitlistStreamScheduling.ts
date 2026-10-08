import type { WaitlistStreamEvent } from "@reintersect/effect/workspaceAccess";
import { Context, type Effect } from "effect";

export interface WaitlistStreamSchedulingService {
  readonly scheduleEvent: (
    event: WaitlistStreamEvent,
    idempotencyKey: string,
  ) => Effect.Effect<void>;
}

export class WaitlistStreamScheduling extends Context.Tag(
  "@reintersect/background-jobs/WaitlistStreamScheduling",
)<WaitlistStreamScheduling, WaitlistStreamSchedulingService>() {}
