import { CircleChatFlag, CircleChatServerLog } from "@reintersect/zero/mutations";
import { circleChatServerLog } from "@reintersect/zero/server";
import { Effect } from "effect";
import { circleChatFlagHook } from "#circleChat/flag";

export const withCircleChatHooks = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provideServiceEffect(CircleChatServerLog, circleChatServerLog),
    Effect.provideService(CircleChatFlag, circleChatFlagHook(true)),
  );
