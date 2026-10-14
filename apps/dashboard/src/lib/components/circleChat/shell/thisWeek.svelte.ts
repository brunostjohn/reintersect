import { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import { startOfWeek } from "$lib/components/circleChat/conversations/conversationsFilters";
import { useZeroQuery } from "$lib/components/zero";
import { countThisWeek, THIS_WEEK_COUNT_LIMIT } from "./thisWeekCount";

export const useCircleThisWeek = (teamId: () => string | undefined) => {
  const since = startOfWeek(Date.now());
  const query = useZeroQuery(() => {
    const id = teamId();

    return id === undefined
      ? undefined
      : getCircleChatConversationsPageQuery({
          teamId: id,
          tab: "all",
          dir: "backward",
          limit: THIS_WEEK_COUNT_LIMIT,
          start: null,
        });
  });
  const count = $derived(
    query.stale || query.error ? 0 : countThisWeek({ rows: query.current ?? [], since }),
  );

  return {
    get count() {
      return count;
    },
  };
};
