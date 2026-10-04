import type { ChatImportTrackStatus } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { isDiscordBotImport } from "#chatImport/discord/lifecycle/bot";
import { ChatImportScheduling } from "#chatImport/scheduling";

const SETTLED_TRACK_STATUSES: ReadonlyArray<ChatImportTrackStatus> = [
  "completed",
  "skipped",
  "failed",
];

export const leaveDiscordGuildOnceHistorySettled = Effect.fn(
  "chatImport.discord.leaveOnceHistorySettled",
)(function* (importId: string) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const row = yield* db.chatImport.findUnique({
    where: { id: importId },
    select: {
      provider: true,
      source: true,
      status: true,
      botLeftAt: true,
      sourceWorkspaceId: true,
      messagesStatus: true,
      filesStatus: true,
    },
  });
  const owed = Option.exists(
    Option.fromNullable(row),
    (found) =>
      isDiscordBotImport(found) &&
      found.status === "active" &&
      found.botLeftAt === null &&
      found.sourceWorkspaceId !== null &&
      Array.contains(SETTLED_TRACK_STATUSES, found.messagesStatus) &&
      Array.contains(SETTLED_TRACK_STATUSES, found.filesStatus),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.discord.leave_after_history": owed,
  });
  yield* scheduling.discordLeave({ importId }).pipe(Effect.when(() => owed));
});
