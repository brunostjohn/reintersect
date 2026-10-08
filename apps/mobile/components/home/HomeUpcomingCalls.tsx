import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useEffect, useState } from "react";
import { withoutDetachedMirrors } from "@/components/calls/callMirrorConnection";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { HomeUpcomingCallRow } from "@/components/home/HomeUpcomingCallRow";
import { orderUpcoming, upcomingWindow } from "@/components/home/upcomingCalls";
import { ListRow } from "@/components/native/ListRow";
import { ListSection } from "@/components/native/ListSection";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));
const LEADING_LIMIT = 3;

const useNow = () => {
  const [nowMs, setNowMs] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), NOW_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return nowMs;
};

export const HomeUpcomingCalls = () => {
  const nowMs = useNow();
  const myMemberId = useMyMemberId();
  const enabled = useCallsEnabled();
  const range = upcomingWindow(nowMs);
  const [rows] = useQuery(enabled && queries.calls.upcomingForMember(range));
  const [mirrorRows] = useQuery(enabled && queries.calls.upcomingMirrorsForMember(range));
  const [connected] = useQuery(enabled && queries.connect.mine());
  const [expanded, setExpanded] = useState(false);
  const calls = orderUpcoming({
    calls: withoutReadOnlyCopies(rows ?? [], connected ?? []),
    mirrors: withoutDetachedMirrors(mirrorRows ?? [], connected ?? []),
    nowMs,
  });
  const rest = calls.length - LEADING_LIMIT;

  if (calls.length === 0) return null;

  return (
    <ListSection testID="homeUpcomingCalls" title={m.calls_recap_upcoming_heading()}>
      {(expanded ? calls : calls.slice(0, LEADING_LIMIT)).map((entry) => (
        <HomeUpcomingCallRow
          key={entry.call.id}
          entry={entry}
          nowMs={nowMs}
          myMemberId={myMemberId}
        />
      ))}
      {rest > 0 ? (
        <ListRow
          testID="homeUpcomingCallsMore"
          title={
            expanded
              ? m.common_actions_show_fewer()
              : m.calls_recap_upcoming_see_more({ count: rest })
          }
          tone="secondary"
          onPress={() => {
            haptics.select();
            setExpanded((current) => !current);
          }}
        />
      ) : null}
    </ListSection>
  );
};
