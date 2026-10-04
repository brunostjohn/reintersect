import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const restartStalledDiscordHistory = Effect.fn(
  "chatImport.sweep.restartStalledDiscordHistory",
)(function* (tick: SweepTick) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const stalled = yield* db.chatImport.findMany({
    where: {
      provider: "discord",
      source: "oauth",
      status: "active",
      circlesConfirmedAt: { not: null },
      optionsConfirmedAt: { not: null },
      messagesStatus: { in: ["idle", "queued", "running"] },
      updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: SWEEP_BATCH_SIZE,
  });

  yield* Effect.forEach(
    stalled,
    ({ id }) => scheduling.discordHistory({ importId: id, restartKey: tick.restartKey }),
    { discard: true },
  );

  return stalled.length;
});
