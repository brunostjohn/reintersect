import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";

interface CircleVisit {
  teamId: string;
  lastSeenActivityId: string | null;
}

export const useCircleActivityVisit = (
  slug: string,
  circle: { id: string; latestActivityId: string | null } | undefined,
) => {
  const zero = useZero();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [visit, setVisit] = useState<CircleVisit | null>(null);
  const markedKey = useRef<string | null>(null);
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const circleId = circle?.id;
  const latestActivityId = circle?.latestActivityId;
  const memberTeamId = membership?.teamId;
  const memberLastSeenActivityId = membership?.lastSeenActivityId;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!(focused && active)) {
      setVisit(null);
      markedKey.current = null;
      return;
    }
    if (!(circleId && memberTeamId === circleId)) return;

    setVisit((current) =>
      current?.teamId === circleId
        ? current
        : { teamId: circleId, lastSeenActivityId: memberLastSeenActivityId ?? null },
    );
    if (
      latestActivityId === null ||
      latestActivityId === undefined ||
      (memberLastSeenActivityId !== null &&
        memberLastSeenActivityId !== undefined &&
        memberLastSeenActivityId >= latestActivityId)
    ) {
      return;
    }
    const key = `${circleId}:${latestActivityId}`;
    if (markedKey.current === key) return;
    markedKey.current = key;
    runMutation(
      zero.mutate(
        mutators.teamMember.markActivitySeen({
          teamId: circleId,
          throughActivityId: latestActivityId,
        }),
      ),
      { silent: true },
    );
  }, [active, circleId, focused, latestActivityId, memberLastSeenActivityId, memberTeamId, zero]);

  return visit && visit.teamId === circleId ? visit.lastSeenActivityId : undefined;
};
