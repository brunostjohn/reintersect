import { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const NEEDS_ME_COUNT_LIMIT = 10;

const formatNeedsMeCount = (count: number) =>
  count >= NEEDS_ME_COUNT_LIMIT ? `${NEEDS_ME_COUNT_LIMIT - 1}+` : String(count);

export const useCircleNeedsMe = (teamId: () => string | undefined) => {
  const query = useZeroQuery(() => {
    const id = teamId();

    return id === undefined
      ? undefined
      : getCircleChatConversationsPageQuery({
          teamId: id,
          tab: "needsMe",
          dir: "backward",
          limit: NEEDS_ME_COUNT_LIMIT,
          start: null,
        });
  });
  const count = $derived(query.stale || query.error ? 0 : (query.current?.length ?? 0));
  const label = $derived(count > 0 ? formatNeedsMeCount(count) : undefined);

  return {
    get count() {
      return count;
    },
    get label() {
      return label;
    },
  };
};
