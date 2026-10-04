import type { SweepTick } from "#chatImport/sweepTick";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { ChatImportScheduling } from "#chatImport/scheduling";
import {
  CHAT_IMPORT_TRACK_STALL_GRACE,
  SWEEP_BATCH_SIZE,
  staleBefore,
} from "#chatImport/sweepTick";

export const scheduleOwedDiscordLeaves = Effect.fn("chatImport.sweep.scheduleOwedDiscordLeaves")(
  function* (tick: SweepTick) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const owed = yield* db.chatImport.findMany({
      where: {
        provider: "discord",
        source: "oauth",
        botLeftAt: null,
        sourceWorkspaceId: { not: null },
        updatedAt: { lt: staleBefore(tick, CHAT_IMPORT_TRACK_STALL_GRACE) },
        OR: [
          { status: { in: ["cancelled", "completed"] } },
          { status: "failed", activeOrganizationId: null },
        ],
      },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      select: { id: true },
      take: SWEEP_BATCH_SIZE,
    });

    yield* Effect.forEach(
      owed,
      ({ id }) => scheduling.discordLeave({ importId: id, restartKey: tick.restartKey }),
      { discard: true },
    );

    return owed.length;
  },
);
