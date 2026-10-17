import type { QueryResultType } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";

export type StatusCustomEmoji = QueryResultType<typeof queries.customEmoji.workspace>[number];

export type StatusCustomEmojiLookup = ReadonlyMap<string, StatusCustomEmoji>;

export const useStatusCustomEmoji = () => {
  const [customEmoji] = useQuery(queries.customEmoji.workspace({}));
  const lookup: StatusCustomEmojiLookup = new Map(
    Array.map(customEmoji, (row) => [row.id, row] as const),
  );

  return lookup;
};
