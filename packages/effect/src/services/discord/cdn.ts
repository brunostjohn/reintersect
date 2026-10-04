import type {
  DiscordEmojiUrlOptions,
  DiscordGuildIconUrlOptions,
  DiscordUserAvatarUrlOptions,
} from "./types";
import { CDN, calculateUserDefaultAvatarIndex } from "@discordjs/rest";
import { Option } from "effect";

const STATIC_IMAGE = { extension: "png", size: 256, forceStatic: true } as const;

const defaultAvatarIndex = Option.liftThrowable(calculateUserDefaultAvatarIndex);

export const discordGuildIconUrl = ({ cdnBaseUrl, guildId, icon }: DiscordGuildIconUrlOptions) =>
  Option.map(icon, (hash) => new CDN(cdnBaseUrl).icon(guildId, hash, STATIC_IMAGE));

export const discordUserAvatarUrl = ({ cdnBaseUrl, userId, avatar }: DiscordUserAvatarUrlOptions) =>
  Option.match(avatar, {
    onSome: (hash) => new CDN(cdnBaseUrl).avatar(userId, hash, STATIC_IMAGE),
    onNone: () =>
      new CDN(cdnBaseUrl).defaultAvatar(defaultAvatarIndex(userId).pipe(Option.getOrElse(() => 0))),
  });

export const discordEmojiUrl = ({ cdnBaseUrl, id, animated }: DiscordEmojiUrlOptions) =>
  new CDN(cdnBaseUrl).emoji(id, { extension: animated ? "gif" : "png" });
