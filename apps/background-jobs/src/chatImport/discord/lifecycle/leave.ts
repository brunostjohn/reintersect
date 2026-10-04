import { PrismaService } from "@reintersect/database";
import { Discord } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import {
  DISCORD_BOT_HOLDING_STATUSES,
  isDiscordBotImport,
} from "#chatImport/discord/lifecycle/bot";

interface LeaveDiscordGuildOptions {
  readonly importId: string;
}

export const leaveDiscordGuild = Effect.fn("chatImport.discord.leaveGuild")(function* ({
  importId,
}: LeaveDiscordGuildOptions) {
  const db = yield* PrismaService;
  const discord = yield* Discord;

  const row = yield* db.chatImport.findUnique({
    where: { id: importId },
    select: { provider: true, source: true, sourceWorkspaceId: true, botLeftAt: true },
  });
  const guildId = Option.fromNullable(row).pipe(
    Option.filter((found) => isDiscordBotImport(found) && found.botLeftAt === null),
    Option.flatMap(({ sourceWorkspaceId }) => Option.fromNullable(sourceWorkspaceId)),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.discord.leaving": Option.isSome(guildId),
  });

  if (Option.isNone(guildId)) return;

  const sharedWith = yield* db.chatImport.count({
    where: {
      id: { not: importId },
      provider: "discord",
      source: "oauth",
      botLeftAt: null,
      sourceWorkspaceId: guildId.value,
      status: { in: [...DISCORD_BOT_HOLDING_STATUSES] },
    },
  });

  yield* Effect.annotateCurrentSpan({ "chat_import.discord.bot_shared": sharedWith > 0 });
  yield* discord.leaveGuild(guildId.value).pipe(
    Effect.catchTag("DiscordRequestError", (error) =>
      Effect.if(error.reason === "notFound", {
        onTrue: () => Effect.void,
        onFalse: () => Effect.fail(error),
      }),
    ),
    Effect.when(() => sharedWith === 0),
  );

  const leftAt = yield* Clock.currentTimeMillis;

  yield* db.chatImport.updateMany({
    where: { id: importId, botLeftAt: null },
    data: { botLeftAt: new Date(leftAt) },
  });
});
