import type { CallSideEffectsShape } from "./types";
import { PrismaService } from "@reintersect/database";
import { Context, Effect, Layer } from "effect";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export class CallSideEffects extends Context.Tag("@reintersect/effect/calls/CallSideEffects")<
  CallSideEffects,
  CallSideEffectsShape
>() {}

export const CallSideEffectsNoop = Layer.succeed(CallSideEffects, {
  scheduleFinalize: () => Effect.void,
  scheduleCap: () => Effect.void,
  scheduleListen: () => Effect.void,
  notifyStarted: () => Effect.void,
  removeCallNotifications: () => Effect.void,
  invalidatePublicPages: () => Effect.void,
  settleDmCall: () => Effect.void,
});

export const invalidateCallInvitePages = Effect.fn("calls.invalidateInvitePages")(
  function* (callId: string) {
    const db = yield* PrismaService;
    const sideEffects = yield* CallSideEffects;

    const invited = yield* db.callInvite.count({ where: { callId, tokenHash: { not: null } } });

    yield* sideEffects.invalidatePublicPages(callId).pipe(Effect.when(() => invited > 0));
  },
  logAndIgnoreFailure({ label: "Invalidating a call's invite pages failed" }),
);
