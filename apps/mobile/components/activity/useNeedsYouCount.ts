import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useNeedsYouCountState = (enabled = true) => {
  const [rows, details] = useQuery(enabled && queries.activity.needsYouCount());
  const count = rows?.length ?? 0;

  return { count, settled: count > 0 || details.type !== "unknown" };
};

export const useNeedsYouCount = (enabled = true) => useNeedsYouCountState(enabled).count;
