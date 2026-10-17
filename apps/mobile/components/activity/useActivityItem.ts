import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { activityEntryOf } from "./activityEntry";
import { seededActivityRow } from "./activityRowSeeds";
import { useChatMessageCard, useNamedActivityEntry } from "./useActivitySubject";

export const useActivityItem = (id: string | null) => {
  const [row, details] = useQuery(id !== null && queries.activity.byId({ id }));
  const live = row !== undefined && row.id === id ? row : undefined;
  const seeded = id === null || details.type !== "unknown" ? undefined : seededActivityRow(id);
  const current = live ?? seeded;
  const relatedCard = useChatMessageCard(current);
  const named = useNamedActivityEntry(
    current === undefined ? undefined : activityEntryOf({ ...current, relatedCard }),
  );

  return {
    entry: named.entry,
    promise: named.promise,
    missing: id !== null && live === undefined && details.type === "complete",
  };
};
