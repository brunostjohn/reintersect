import type { ChatImportRow, ChatImportTrackStatus } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { isChatMode } from "#chatImport/chatMode";
import { advanceImportedPostMemoryCursors } from "#chatImport/memoryCursor";
import { MemoryScheduling } from "#memory/scheduling";

export const LIVE_IMPORT_STATUSES = ["active", "completed"] as const;

interface MoveMemoryTrackOptions {
  readonly importId: string;
  readonly from: ReadonlyArray<ChatImportTrackStatus>;
  readonly to: ChatImportTrackStatus;
}

export const moveMemoryTrack = Effect.fn("chatImport.moveMemoryTrack")(function* ({
  importId,
  from,
  to,
}: MoveMemoryTrackOptions) {
  const db = yield* PrismaService;

  const moved = yield* db.chatImport.updateMany({
    where: {
      id: importId,
      status: { in: [...LIVE_IMPORT_STATUSES] },
      memoryStatus: { in: [...from] },
    },
    data: { memoryStatus: to },
  });

  return moved.count > 0;
});

export const queueChatImportMemory = Effect.fn("chatImport.queueMemory")(function* (
  chatImport: ChatImportRow,
) {
  const memoryScheduling = yield* MemoryScheduling;

  const importId = chatImport.id;

  yield* advanceImportedPostMemoryCursors(importId).pipe(Effect.when(() => isChatMode(chatImport)));

  const queued = yield* moveMemoryTrack({
    importId,
    from: ["idle"],
    to: chatImport.includeMemory ? "queued" : "skipped",
  });

  yield* memoryScheduling
    .scheduleChatImportMemory({ importId, unitsDone: 0 })
    .pipe(Effect.when(() => queued && chatImport.includeMemory));
});
