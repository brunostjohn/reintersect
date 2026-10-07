import type { ActorIdentityRow } from "@reintersect/database";
import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { DiscordReplyTarget } from "@reintersect/tiptap/server";
import type { DiscordAuthorRow, DiscordPerson } from "#connect/discord/types";
import type { ApplyConnection } from "#connect/reintersect/types";
import { m } from "@reintersect/copy/messages";
import {
  actorIdentity,
  backendUrl,
  connectAvatarUrl,
  deriveAvatarKey,
} from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, String } from "effect";
import { DISCORD_THREAD_NAME_MAX_CHARS, DISCORD_USERNAME_MAX_CHARS } from "#connect/discord/types";
import { loadReintersectWorkspaces, localPersonName } from "#connect/slack/names";

const RESERVED_WORDS = /discord|clyde/giu;

const FORBIDDEN_CHARACTERS = /[@#:`]/gu;

const WHITESPACE = /\s+/gu;

const ELLIPSIS = "…";

const withoutReservedWords = (name: string): string => {
  const stripped = name.replace(RESERVED_WORDS, "");

  return stripped === name ? name : withoutReservedWords(stripped);
};

export const clipToUnits = (text: string, max: number) => {
  const characters = Array.fromIterable(text);
  const ends = Array.scan(characters, 0, (total, character) => total + character.length);
  const kept = Option.getOrElse(
    Array.findLastIndex(ends, (end) => end <= max),
    () => 0,
  );

  return Array.join(Array.take(characters, kept), "");
};

export const clipText = (text: string, max: number) =>
  text.length <= max
    ? text
    : `${String.trimEnd(clipToUnits(text, max - ELLIPSIS.length))}${ELLIPSIS}`;

export const singleLine = (text: string) =>
  Option.liftPredicate(String.trim(text.replace(WHITESPACE, " ")), String.isNonEmpty);

export const discordUsername = (name: string) =>
  pipe(
    singleLine(withoutReservedWords(name.replace(FORBIDDEN_CHARACTERS, ""))),
    Option.map((line) => String.trim(clipToUnits(line, DISCORD_USERNAME_MAX_CHARS))),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => m.connect_discord_member_fallback()),
  );

export const discordThreadName = (title: string) =>
  pipe(
    singleLine(title),
    Option.map((line) => clipText(line, DISCORD_THREAD_NAME_MAX_CHARS)),
    Option.getOrElse(() => m.connect_discord_thread_fallback()),
  );

export const discordPerson = (author: DiscordAuthorRow) =>
  ({
    name: actorIdentity(author).name,
    externalUserId: author.externalUserId,
    sourcePeerId: author.sourcePeerId,
  }) satisfies DiscordPerson;

export const discordUserIdOf = (person: DiscordPerson, discordPeerId: string) =>
  Option.filter(
    Option.fromNullable(person.externalUserId),
    () => person.sourcePeerId === discordPeerId,
  );

export const discordReplyTarget = (person: DiscordPerson, discordPeerId: string) =>
  ({
    name: person.name,
    userId: discordUserIdOf(person, discordPeerId),
  }) satisfies DiscordReplyTarget;

export interface DiscordAuthorOptions {
  readonly actor: ActorIdentityRow;
  readonly connection: ApplyConnection;
  readonly sourcePeer: TeamConnectionPeer;
}

export const discordAuthor = Effect.fn("connect.discord.author")(function* ({
  actor,
  connection,
  sourcePeer,
}: DiscordAuthorOptions) {
  const workspaces = yield* loadReintersectWorkspaces(connection.id);

  const identity = actorIdentity(actor);

  return {
    username: discordUsername(localPersonName({ name: identity.name, workspaces, sourcePeer })),
    avatarUrl: pipe(
      identity.avatar,
      Option.map(() =>
        connectAvatarUrl({
          backendUrl,
          actorId: actor.id,
          key: deriveAvatarKey({ nonce: connection.linkNonce, actorId: actor.id }),
        }),
      ),
      Option.getOrUndefined,
    ),
  };
});
