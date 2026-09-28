import type { SlackImportRow, SlackImportTrackStatus } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { MemoryScheduling } from "#memory/scheduling";

export const LIVE_IMPORT_STATUSES = ["active", "completed"] as const;

interface MoveMemoryTrackOptions {
  readonly importId: string;
  readonly from: ReadonlyArray<SlackImportTrackStatus>;
  readonly to: SlackImportTrackStatus;
}

export const moveMemoryTrack = Effect.fn("slackImport.moveMemoryTrack")(function* ({
  importId,
  from,
  to,
}: MoveMemoryTrackOptions) {
  const db = yield* PrismaService;

  const moved = yield* db.slackImport.updateMany({
    where: {
      id: importId,
      status: { in: [...LIVE_IMPORT_STATUSES] },
      memoryStatus: { in: [...from] },
    },
    data: { memoryStatus: to },
  });

  return moved.count > 0;
});

export const queueSlackImportMemory = Effect.fn("slackImport.queueMemory")(function* (
  slackImport: SlackImportRow,
) {
  const memoryScheduling = yield* MemoryScheduling;

  const importId = slackImport.id;
  const queued = yield* moveMemoryTrack({
    importId,
    from: ["idle"],
    to: slackImport.includeMemory ? "queued" : "skipped",
  });

  yield* memoryScheduling
    .scheduleSlackImportMemory({ importId, unitsDone: 0 })
    .pipe(Effect.when(() => queued && slackImport.includeMemory));
});
