import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const restartTokenRevocations = Effect.fn("chatImport.sweep.restartTokenRevocations")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const released = yield* db.chatImport.findMany({
      where: {
        updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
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
