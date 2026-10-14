import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const restartStalledStructure = Effect.fn("chatImport.sweep.restartStalledStructure")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const stalled = yield* db.chatImport.findMany({
      where: {
        status: { in: ["active", "completed"] },
        historyMode: "chat",
        structureStatus: { in: ["queued", "running"] },
        updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
      },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true, structureStep: true },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      stalled,
      ({ id, structureStep }) =>
        scheduling.structure({ importId: id, step: structureStep, restartKey: tick.restartKey }),
      { discard: true },
    );

    return stalled.length;
  },
);
