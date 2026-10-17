import { useQuery } from "@reintersect/database/zero/react";
import { getCircleChatConversationsPageQuery } from "@reintersect/zero";
import { NEEDS_ME_COUNT_LIMIT, needsMeLabel } from "./circleChatViews";

export const useCircleNeedsMe = (teamId: string) => {
  const [rows] = useQuery(
    getCircleChatConversationsPageQuery({
      teamId,
      tab: "needsMe",
      dir: "backward",
      limit: NEEDS_ME_COUNT_LIMIT,
      start: null,
    }),
  );

  return needsMeLabel(rows.length);
};
