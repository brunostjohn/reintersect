import type { ArchiveReaction } from "@reintersect/chat-import";
import type { DiscordReaction } from "./types.ts";
import { Array } from "effect";

export const discordReactions = (reactions: ReadonlyArray<DiscordReaction>) =>
  Array.map(
    reactions,
    (reaction): ArchiveReaction => ({
      name: reaction.name,
      unicode: reaction.emojiId === null ? reaction.name : null,
      count: reaction.count,
      sourceUserIds: [],
    }),
  );
