import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useEffect, useState } from "react";
import { withoutDetachedMirrors } from "@/components/calls/callMirrorConnection";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { orderUpcoming, upcomingWindow } from "@/components/home/upcomingCalls";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));

const useNow = () => {
  const [nowMs, setNowMs] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), NOW_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return nowMs;
};

export const useHomeUpcoming = () => {
  const nowMs = useNow();
  const myMemberId = useMyMemberId();
  const enabled = useCallsEnabled();
  const range = upcomingWindow(nowMs);
  const [rows] = useQuery(enabled && queries.calls.upcomingForMember(range));
  const [mirrorRows] = useQuery(enabled && queries.calls.upcomingMirrorsForMember(range));
  const [connected] = useQuery(enabled && queries.connect.mine());
  const [expanded, setExpanded] = useState(false);

  return {
    calls: orderUpcoming({
      calls: withoutReadOnlyCopies(rows ?? [], connected ?? []),
      mirrors: withoutDetachedMirrors(mirrorRows ?? [], connected ?? []),
      nowMs,
    }),
    expanded,
    nowMs,
    myMemberId,
    toggleExpanded: () => {
      haptics.select();
      setExpanded((current) => !current);
    },
  };
};

export type HomeUpcoming = ReturnType<typeof useHomeUpcoming>;
