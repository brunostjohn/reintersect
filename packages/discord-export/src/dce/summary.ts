import type { SnapshotPerson } from "@reintersect/chat-import";
import type { DiscordAuthor } from "#types";
import type { DceEmoji, DceMessage } from "./schema.ts";
import type { DceCustomEmoji, DceExportFile, DceFileSummary, DceRole } from "./types.ts";
import { Array, HashMap, Option, Order, pipe } from "effect";
import { dceChannel } from "./channel.ts";
import { dceToDiscordMessages } from "./messages.ts";
import { assetUrl } from "./paths.ts";

const person = (author: DiscordAuthor): SnapshotPerson => ({
  sourceUserId: author.id,
  teamId: null,
  displayName: author.displayName,
  realName: "",
  username: author.username || null,
  title: "",
  email: null,
  avatarUrl: author.avatarUrl,
  isBot: author.isBot,
  isDeleted: false,
  isGuest: false,
  isAdmin: false,
  tz: null,
});

const SNOWFLAKE = /^\d{1,20}$/;

export const uniqueBy = <A>(items: ReadonlyArray<A>, key: (item: A) => string) =>
  Array.fromIterable(
    HashMap.values(
      HashMap.fromIterable(Array.map(Array.reverse(items), (item) => [key(item), item] as const)),
    ),
  );

export const newestOf = (times: ReadonlyArray<number | null>) =>
  Array.match(
    Array.filterMap(times, (time) => Option.fromNullable(time)),
    {
      onEmpty: () => null,
      onNonEmpty: (nonEmpty) => Array.max(nonEmpty, Order.number),
    },
  );

const messageEmoji = (message: DceMessage) => [
  ...(message.inlineEmojis ?? []),
  ...Array.flatMap(message.embeds ?? [], (embed) => embed.inlineEmojis ?? []),
  ...Array.map(message.reactions ?? [], (reaction) => reaction.emoji),
];

const customEmoji = (entryName: string, emoji: DceEmoji) =>
  pipe(
    Option.fromNullable(emoji.id),
    Option.filter((id) => SNOWFLAKE.test(id)),
    Option.map(
      (id): DceCustomEmoji => ({
        id,
        name: emoji.name || emoji.code || id,
        animated: emoji.isAnimated ?? false,
        imageUrl: assetUrl(entryName, emoji.imageUrl),
      }),
    ),
  );

const roles = (message: DceMessage) =>
  Array.map(
    message.author.roles ?? [],
    (role): DceRole => ({ id: role.id, name: role.name || role.id }),
  );

export const summarizeDceFile = (file: DceExportFile): DceFileSummary => {
  const messages = dceToDiscordMessages(file);
  const authors = uniqueBy(
    Array.map(messages, (message) => message.author),
    (author) => author.id,
  );

  return {
    entryName: file.entryName,
    guild: {
      id: file.guild.id,
      name: file.guild.name || file.guild.id,
      iconUrl: assetUrl(file.entryName, file.guild.iconUrl),
    },
    info: dceChannel(file),
    messageCount: messages.length,
    invalidCount: file.invalidCount,
    newestMessageMs: newestOf(Array.map(messages, (message) => message.timestampMs)),
    humanAuthorIds: Array.filterMap(authors, (author) =>
      author.isBot ? Option.none() : Option.some(author.id),
    ),
    people: Array.map(authors, person),
    roles: uniqueBy(Array.flatMap(file.messages, roles), (role) => role.id),
    customEmoji: uniqueBy(
      Array.filterMap(Array.flatMap(file.messages, messageEmoji), (emoji) =>
        customEmoji(file.entryName, emoji),
      ),
      (emoji) => emoji.id,
    ),
  };
};
