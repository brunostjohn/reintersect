import type { QueryResultType } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Record as EffectRecord } from "effect";

const RECENTS_LIMIT = 20;

type SearchRow = QueryResultType<typeof queries.searches>[number];

export interface RecentSearch {
  key: string;
  search: SearchRow;
  ids: readonly string[];
}

const TARGET_ID_BY_TYPE: Record<string, (search: SearchRow) => string | undefined> = {
  post: (search) => search.selectedPost?.id,
  circle: (search) => search.selectedCircle?.id,
  member: (search) => search.selectedMember?.id,
  decision: (search) => search.selectedDecision?.id,
  file: (search) => search.selectedFileUpload?.id,
  agent_conversation: (search) => search.selectedAgentConversation?.id,
};

export const useRecentSearches = () => {
  const [rows, details] = useQuery(queries.searches({ limit: RECENTS_LIMIT, surface: "palette" }));
  const targeted = (rows ?? []).flatMap((search) => {
    const key = TARGET_ID_BY_TYPE[search.type]?.(search);
    return key === undefined ? [] : [{ key, search }];
  });
  const recents = EffectRecord.values(Array.groupBy(targeted, ({ key }) => key)).map(
    ([first, ...rest]): RecentSearch => ({
      key: first.key,
      search: first.search,
      ids: [first.search.id, ...rest.map(({ search }) => search.id)],
    }),
  );

  return { recents, loaded: details.type !== "unknown" };
};
