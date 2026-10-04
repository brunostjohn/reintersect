import type { SlackExportReaction } from "#schema";
import { Array, Option } from "effect";
import { shortcodeToUnicode } from "./emoji.ts";

export const convertReactions = (
  reactions: ReadonlyArray<SlackExportReaction> | null | undefined,
) =>
  Array.map(reactions ?? [], (reaction) => ({
    name: reaction.name,
    unicode: Option.getOrNull(shortcodeToUnicode(reaction.name)),
    count: reaction.count ?? reaction.users?.length ?? 0,
    sourceUserIds: reaction.users ?? [],
  }));
