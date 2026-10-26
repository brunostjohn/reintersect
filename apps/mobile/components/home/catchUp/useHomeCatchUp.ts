import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { listSettled } from "@/components/home/querySettled";
import { useHomeArrival } from "./useHomeArrival";
import { useHomeBrief } from "./useHomeBrief";
import { useHomeLookedAt } from "./useHomeLookedAt";
import { useHomeSince } from "./useHomeSince";

export const useHomeCatchUp = (enabled: boolean) => {
  const lookedAt = useHomeLookedAt(enabled);
  const arrival = useHomeArrival({ enabled, refreshedAt: lookedAt });
  const since = useHomeSince({
    enabled,
    ready: arrival.settled,
    since: arrival.since,
    until: arrival.until,
  });
  const brief = useHomeBrief({
    awayWindow: arrival.awayWindow,
    windowEndedAt: arrival.briefWindowEndedAt,
    circles: since.circles,
  });
  const [needsYou, needsDetails] = useQuery(enabled && queries.activity.openRequestCount());
  const [painted, setPainted] = useState(false);
  const settled = since.settled && brief.settled && listSettled(needsYou, needsDetails);

  if (settled && !painted) setPainted(true);

  return {
    settled: painted || settled,
    failed: arrival.failed,
    retry: arrival.retry,
    now: arrival.now,
    since: arrival.since,
    awayWindow: arrival.awayWindow,
    brief,
    sinceLines: since.lines,
    needsYou: needsYou?.length ?? 0,
  };
};

export type HomeCatchUpState = ReturnType<typeof useHomeCatchUp>;
