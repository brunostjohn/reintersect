import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { CallMissedNotification } from "#notifications/callMissed";
import { CallRingingNotification } from "#notifications/callRinging";
import {
  CALL_ID,
  callNotificationTestLayer,
  type RunnableCallNotification,
} from "#testFixtures/calls";

const CALLER_ID = "member-a";
const CALLEE_ID = "member-b";

const dmCall = { createdById: CALLER_ID, dmMemberAId: CALLER_ID, dmMemberBId: CALLEE_ID };

const ringing = CallRingingNotification as unknown as RunnableCallNotification<{
  callId: string;
}>;
const missed = CallMissedNotification as unknown as RunnableCallNotification<{ callId: string }>;

const prismaWith = (call: object | null, activeCallee = 1) => ({
  call: { findFirst: vi.fn(() => Effect.succeed(call)) },
  member: { count: vi.fn(() => Effect.succeed(activeCallee)) },
});

describe("CallRingingNotification", () => {
  it.effect("rings only the other person while the ring is unresolved", () => {
    const prisma = prismaWith(dmCall);

    return Effect.gen(function* () {
      const members = yield* ringing.membersToNotify({ callId: CALL_ID }, { actorId: CALLER_ID });

      expect(members).toStrictEqual([CALLEE_ID]);
      expect(prisma.call.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: CALL_ID,
            createdById: CALLER_ID,
            ringOutcome: null,
            status: { in: ["scheduled", "live"] },
          },
        }),
      );
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("rings nobody for a circle call, a deactivated callee or without a caller", () =>
    Effect.gen(function* () {
      const circle = yield* ringing
        .membersToNotify({ callId: CALL_ID }, { actorId: CALLER_ID })
        .pipe(
          Effect.provide(
            callNotificationTestLayer(
              prismaWith({ createdById: CALLER_ID, dmMemberAId: null, dmMemberBId: null }),
            ),
          ),
        );
      const deactivated = yield* ringing
        .membersToNotify({ callId: CALL_ID }, { actorId: CALLER_ID })
        .pipe(Effect.provide(callNotificationTestLayer(prismaWith(dmCall, 0))));
      const anonymous = yield* ringing
        .membersToNotify({ callId: CALL_ID }, {})
        .pipe(Effect.provide(callNotificationTestLayer(prismaWith(dmCall))));

      expect(circle).toStrictEqual([]);
      expect(deactivated).toStrictEqual([]);
      expect(anonymous).toStrictEqual([]);
    }),
  );
});

describe("CallMissedNotification", () => {
  it.effect("tells the callee about a missed ring", () => {
    const prisma = prismaWith(dmCall);

    return Effect.gen(function* () {
      const members = yield* missed.membersToNotify({ callId: CALL_ID }, { actorId: CALLER_ID });

      expect(members).toStrictEqual([CALLEE_ID]);
      expect(prisma.call.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: CALL_ID, ringOutcome: "missed" },
        }),
      );
    }).pipe(Effect.provide(callNotificationTestLayer(prisma)));
  });

  it.effect("tells nobody when the ring was answered or declined", () =>
    Effect.gen(function* () {
      const members = yield* missed
        .membersToNotify({ callId: CALL_ID }, { actorId: CALLER_ID })
        .pipe(Effect.provide(callNotificationTestLayer(prismaWith(null))));

      expect(members).toStrictEqual([]);
    }),
  );
});
