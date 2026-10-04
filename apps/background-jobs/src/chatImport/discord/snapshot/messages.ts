import type { DiscordMessage, DiscordUser } from "@reintersect/effect/services";
import { DISCORD_MESSAGE_TYPES } from "@reintersect/discord-export";
import { HashSet, Match, Option, pipe } from "effect";

const CONTENT_TYPES = HashSet.fromIterable<number>([
  DISCORD_MESSAGE_TYPES.default,
  DISCORD_MESSAGE_TYPES.reply,
  DISCORD_MESSAGE_TYPES.threadStarter,
]);

const COMMAND_TYPES = HashSet.fromIterable<number>([
  DISCORD_MESSAGE_TYPES.chatInputCommand,
  DISCORD_MESSAGE_TYPES.contextMenuCommand,
]);

export const sampleClass = (message: DiscordMessage) =>
  Match.value(message).pipe(
    Match.when(
      ({ type }) => HashSet.has(COMMAND_TYPES, type),
      () => "bot" as const,
    ),
    Match.when(
      ({ type }) => !HashSet.has(CONTENT_TYPES, type),
      () => "noise" as const,
    ),
    Match.when(
      ({ author, webhookId }) => author.bot || author.system || Option.isSome(webhookId),
      () => "bot" as const,
    ),
    Match.orElse(() => "keep" as const),
  );

export const nonEmpty = (value: string) =>
  Option.liftPredicate(value.trim(), (text) => text.length > 0);

export const authorName = (user: Pick<DiscordUser, "id" | "globalName" | "username">) =>
  pipe(
    Option.flatMap(user.globalName, nonEmpty),
    Option.orElse(() => nonEmpty(user.username)),
    Option.getOrElse(() => user.id),
  );
