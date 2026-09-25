import type { RecentActivityItem } from "./recentActivityCollapse";
import { Array, Match, Option } from "effect";
import { reactionKeyToShortcode, resolveReactionEmoji } from "#emoji/reactionSignals";

export const UNKNOWN_CUSTOM_EMOJI_LABEL = "[custom emoji]";

const reactionKeyOf = (item: RecentActivityItem) =>
  Match.value(item).pipe(
    Match.when({ kind: "reactionGiven" }, ({ emoji }) => Option.some(emoji)),
    Match.orElse(() => Option.none<string>()),
  );

interface LoadCustomEmojiNamesOptions {
  readonly orgId: string;
  readonly items: ReadonlyArray<RecentActivityItem>;
}

export const loadCustomEmojiNames = ({ orgId, items }: LoadCustomEmojiNamesOptions) =>
  resolveReactionEmoji({ orgId, keys: Array.filterMap(items, reactionKeyOf) });

export const reactionEmojiLabel = (key: string, namesById: ReadonlyMap<string, string>) =>
  Option.getOrElse(reactionKeyToShortcode(key, namesById), () => UNKNOWN_CUSTOM_EMOJI_LABEL);
