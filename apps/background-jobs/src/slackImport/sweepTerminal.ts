import type { SweepTick } from "#slackImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { SLACK_TRACK_STALL_GRACE, SWEEP_BATCH_SIZE, staleBefore } from "#slackImport/sweepTick";

export const restartTokenRevocations = Effect.fn("slackImport.sweep.restartTokenRevocations")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* SlackImportScheduling;

    const released = yield* db.slackImport.findMany({
      where: {
        updatedAt: { lt: staleBefore(tick, SLACK_TRACK_STALL_GRACE) },
        private: { is: { tokenEnvelope: { not: null } } },
        OR: [
          { status: "cancelled" },
          { status: "failed", dismissedAt: { not: null }, activeOrganizationId: null },
        ],
      },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      released,
      ({ id }) =>
        scheduling.finalize({ importId: id, reason: "cancelled", restartKey: tick.restartKey }),
      { discard: true },
    );

    return released.length;
  },
);
