import type { DiscordAnnounceChannelRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, String } from "effect";

export const DISCORD_MESSAGE_MAX_LENGTH = 2000;

export const DISCORD_MESSAGE_COUNTER_FROM = 200;

export const defaultDiscordAnnouncement = (workspaceName: string | null | undefined) =>
  Option.fromNullable(workspaceName).pipe(
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.match({
      onNone: () => m.chat_import_announce_discord_default_unnamed(),
      onSome: (workspace) => m.chat_import_announce_discord_default({ workspace }),
    }),
  );

export const defaultDiscordChannel = (channels: ReadonlyArray<DiscordAnnounceChannelRow>) =>
  Array.findFirst(channels, (channel) => channel.isGeneral).pipe(
    Option.orElse(() => Array.head(channels)),
  );

export const channelOfPermalink = (
  channels: ReadonlyArray<DiscordAnnounceChannelRow>,
  permalink: string | null,
) =>
  Option.fromNullable(permalink).pipe(
    Option.flatMap(Option.liftThrowable((url: string) => new URL(url))),
    Option.flatMap(({ pathname }) => Array.get(String.split(pathname, "/"), 3)),
    Option.flatMap((sourceChannelId) =>
      Array.findFirst(channels, (channel) => channel.sourceChannelId === sourceChannelId),
    ),
  );
