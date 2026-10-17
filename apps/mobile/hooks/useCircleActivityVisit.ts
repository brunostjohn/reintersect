import type { TeamHeadSource } from "@reintersect/zero/helpers";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { CIRCLE_VISIT_THROTTLE } from "@reintersect/zero/mutations";
import { Duration } from "effect";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";

const CIRCLE_VISIT_THROTTLE_MS = Duration.toMillis(CIRCLE_VISIT_THROTTLE);

interface CircleVisit {
  teamId: string;
  lastSeenActivityId: string | null;
}

interface VisitedCircle extends TeamHeadSource {
  readonly id: string;
}

export const useCircleActivityVisit = (slug: string, circle: VisitedCircle | undefined) => {
  const zero = useZero();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [visit, setVisit] = useState<CircleVisit | null>(null);
  const markedKey = useRef<string | null>(null);
  const visitAttempts = useRef(new Map<string, number>());
  const [membership] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const circleId = circle?.id;
  const latestActivityId = circle === undefined ? undefined : teamHead(circle).latestActivityId;
  const memberTeamId = membership?.teamId;
  const memberLastSeenActivityId =
    membership === undefined ? undefined : teamMemberReadState(membership).lastSeenActivityId;
  const memberDisabled = membership?.disabled;
  const memberLastVisitedAt = membership?.lastVisitedAt;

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

  useEffect(() => {
    if (!(focused && active && circleId && memberTeamId === circleId) || memberDisabled !== false) {
      return;
    }
    const now = Date.now();
    const lastVisit = Math.max(memberLastVisitedAt ?? 0, visitAttempts.current.get(circleId) ?? 0);
    if (now - lastVisit < CIRCLE_VISIT_THROTTLE_MS) return;
    visitAttempts.current.set(circleId, now);
    runMutation(zero.mutate(mutators.circleMembership.markVisited({ teamId: circleId })), {
      silent: true,
    });
  }, [active, circleId, focused, memberDisabled, memberLastVisitedAt, memberTeamId, zero]);

  return visit && visit.teamId === circleId ? visit.lastSeenActivityId : undefined;
};
