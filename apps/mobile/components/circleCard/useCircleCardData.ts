import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useState } from "react";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { observeMutation } from "@/lib/optimisticMutation";
import { usePresenceReader } from "@/lib/presence/context";
import { showToast } from "@/lib/toast";
import {
  circleCardAction,
  circleCardCircle,
  circleCardFaces,
  circleMembers,
} from "./circleCardModel";

export type CircleCardState = "loading" | "ready" | "unavailable" | "failed";

export const useCircleCardData = (slug: string) => {
  const z = useZero();
  const presence = usePresenceReader();
  const [row, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [membership, membershipDetails] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const memberCount = useCircleMemberCount(slug);
  const [joinPending, setJoinPending] = useState(false);

  const circle = row ? circleCardCircle(row) : undefined;
  const faces = row ? circleCardFaces(circleMembers(row), presence.presenceOf) : [];
  const membershipKnown = membership !== undefined || membershipDetails.type === "complete";
  const action =
    circle && membershipKnown ? circleCardAction(circle.visibility, membership) : undefined;

  const state = (): CircleCardState => {
    if (row === undefined && circleDetails.type === "error") return "failed";
    if (row === undefined && circleDetails.type === "complete") return "unavailable";
    if (row === undefined) return "loading";

    return "ready";
  };

  const join = () => {
    if (!circle || joinPending) return;

    setJoinPending(true);
    const outcome = observeMutation(() =>
      z.mutate(mutators.circleMembership.join({ teamId: circle.id })),
    );
    void outcome.applied.then(() => setJoinPending(false));
    void outcome.confirmed.then((joined) => {
      if (!joined) showToast({ kind: "error", title: m.circles_join_failed() });
    });
  };

  return { state: state(), circle, faces, memberCount, action, joinPending, join };
};
