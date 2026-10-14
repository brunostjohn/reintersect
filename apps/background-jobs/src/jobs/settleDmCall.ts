import { PrismaService } from "@reintersect/database";
import { claimDmRingOutcome, dmCallCalleeOf, markCallEnded } from "@reintersect/effect/calls";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { writeDmCallPhase } from "#calls/dmCallMessage";
import { Notifications } from "#exports/services/notifications";
import { createJob } from "#lib/jobs/index";

export const SettleDmCall = createJob({
  id: "settle-dm-call",
  payload: Schema.Struct({
    callId: Schema.String,
    trigger: Schema.Literal("timeout", "declined", "ended"),
  }),
  run: Effect.fn("SettleDmCallJob.run")(function* ({ callId, trigger }) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;

    yield* Effect.annotateCurrentSpan({ callId, trigger });

    const nowMs = yield* Clock.currentTimeMillis;

    yield* claimDmRingOutcome({ callId, outcome: "missed", nowMs }).pipe(
      Effect.when(() => trigger !== "declined"),
    );

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: {
        status: true,
        ringOutcome: true,
        createdById: true,
        dmMemberAId: true,
        dmMemberBId: true,
      },
    });
    const settled = Option.flatMap(Option.fromNullable(call), (row) =>
      Option.map(dmCallCalleeOf(row), (callee) => ({ call: row, calleeId: callee })),
    );

    if (Option.isNone(settled)) {
      return yield* Effect.logInfo("Skipped settling a call outside a DM", { callId });
    }

    const { call: found, calleeId } = settled.value;
    const open = found.status === "scheduled" || found.status === "live";

    yield* Match.value(found.ringOutcome).pipe(
      Match.when("missed", () =>
        markCallEnded({ callId, reason: "neverJoined", endedById: null, nowMs }).pipe(
          Effect.when(() => open),
          Effect.zipRight(writeDmCallPhase({ callId, phase: "missed" })),
          Effect.zipRight(
            notify("call-missed", {
              payload: { callId },
              actorId: found.createdById,
              idempotencyKey: `call-missed:${callId}`,
            }),
          ),
        ),
      ),
      Match.when("declined", () =>
        markCallEnded({ callId, reason: "endedByMember", endedById: calleeId, nowMs }).pipe(
          Effect.when(() => open),
          Effect.zipRight(writeDmCallPhase({ callId, phase: "ended" })),
        ),
      ),
      Match.when("answered", () =>
        writeDmCallPhase({ callId, phase: "ended" }).pipe(Effect.when(() => !open)),
      ),
      Match.orElse(() => Effect.void),
    );
  }),
});
