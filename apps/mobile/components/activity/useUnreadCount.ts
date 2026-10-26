import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useUnreadCount = (enabled = true) => {
  const [rows] = useQuery(enabled && queries.activity.unreadCount());

  return rows?.length ?? 0;
};
