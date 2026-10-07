import type { DiscordMessage, DiscordThread } from "#services/discord/types";
import { Effect, Schema } from "effect";
import { DiscordMessageSchema } from "#services/discord/messageSchema";
import { DiscordThreadSchema } from "#services/discord/schema";

export const DISCORD_CATCH_UP_MARKER = "reintersect_catch_up";

interface GuildScoped {
  readonly guildId: string;
}

export const discordMessageWire = Effect.fn("discord.gateway.wire.message")(function* (
  message: DiscordMessage,
  { guildId }: GuildScoped,
) {
  const wire = yield* Schema.encode(DiscordMessageSchema)(message);

  return { ...wire, guild_id: guildId, [DISCORD_CATCH_UP_MARKER]: true };
});

export const discordThreadWire = Effect.fn("discord.gateway.wire.thread")(function* (
  thread: DiscordThread,
  { guildId }: GuildScoped,
) {
  const wire = yield* Schema.encode(DiscordThreadSchema)(thread);

  return { ...wire, guild_id: guildId, [DISCORD_CATCH_UP_MARKER]: true };
});
