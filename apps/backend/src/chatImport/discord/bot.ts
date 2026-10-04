import type { Prisma } from "@reintersect/database";
import type { ChatImportStatus } from "@reintersect/database/generatedClient";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { Discord } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "#chatImport/jobOptions";

export const DISCORD_BOT_HOLDING_STATUSES: ReadonlyArray<ChatImportStatus> = ["active", "failed"];

export const isDiscordBotImport = ({ provider, source }: Prisma.ChatImportModel) =>
  provider === "discord" && source === "oauth";

const botStillInServer = (chatImport: Prisma.ChatImportModel) =>
  isDiscordBotImport(chatImport) &&
  chatImport.sourceWorkspaceId !== null &&
  chatImport.botLeftAt === null;

export const leaveUnusedDiscordServer = Effect.fn("chatImport.discord.leaveUnusedServer")(
  function* (guildId: string) {
    const db = yield* PrismaService;
    const discord = yield* Discord;

    const holders = yield* db.chatImport.count({
      where: {
        provider: "discord",
        source: "oauth",
        sourceWorkspaceId: guildId,
        status: { in: [...DISCORD_BOT_HOLDING_STATUSES] },
        botLeftAt: null,
      },
    });

    yield* Effect.annotateCurrentSpan({ "chat_import.discord.bot_held": holders > 0 });

    if (holders > 0) return;

    yield* discord.leaveGuild(guildId);
  },
);

export const scheduleDiscordLeave = Effect.fn("chatImport.discord.scheduleLeave")(function* (
  chatImport: Prisma.ChatImportModel,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("chat-import-discord-leave", {
    payload: { importId: chatImport.id },
    idempotencyKey: `${chatImport.id}-leave`,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  }).pipe(Effect.when(() => botStillInServer(chatImport)));
});

export const startDiscordTracks = Effect.fn("chatImport.discord.startTracks")(function* (
  chatImport: Prisma.ChatImportModel,
) {
  const schedule = yield* BackgroundJobs;

  const request = {
    payload: { importId: chatImport.id },
    idempotencyKey: chatImport.id,
    attempts: CHAT_IMPORT_JOB_ATTEMPTS,
    backoff: CHAT_IMPORT_JOB_BACKOFF,
  };

  yield* schedule("chat-import-avatars", request);
  yield* schedule("chat-import-discord-history", request).pipe(
    Effect.when(() => isDiscordBotImport(chatImport)),
  );
});
