import type { CallLiveHooksShape, LiveMinuteOutcome } from "./types";
import { Context, Effect, Layer, Option } from "effect";

export class CallLiveHooks extends Context.Tag("@reintersect/background-jobs/CallLiveHooks")<
  CallLiveHooks,
  CallLiveHooksShape
>() {}

export const QUIET_MINUTE: LiveMinuteOutcome = { echoes: [], agenda: Option.none(), items: [] };

export const CallLiveHooksNoop = Layer.succeed(CallLiveHooks, {
  onSegment: () => Effect.succeedNone,
  onMinute: () => Effect.succeed(QUIET_MINUTE),
  onGuestJoined: () => Effect.succeedNone,
});
