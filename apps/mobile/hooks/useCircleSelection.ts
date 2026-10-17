import { withoutReadOnlyCopies } from "@reintersect/connect-svelte/connectIdentity";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

export interface SelectableCircle {
  teamId: string;
  slug: string;
  name: string;
  emoji: string | null;
}

export const useCircleSelection = (initialTeamId?: string | null) => {
  const params = useLocalSearchParams<{ circleSlug?: string }>();
  const [chosen, setChosen] = useState<SelectableCircle | null>(null);
  const [memberships, membershipsDetails] = useQuery(queries.circles.myCircles());
  const [connected] = useQuery(queries.connect.mine());

  const circles: SelectableCircle[] = withoutReadOnlyCopies(memberships, connected).flatMap(
    (membership) =>
      membership.team
        ? [
            {
              emoji: membership.team.emoji,
              name: membership.team.name,
              slug: membership.team.slug,
              teamId: membership.team.id,
            },
          ]
        : [],
  );

  const liveCircle = (slug: string | undefined) =>
    circles.find((entry) => entry.slug === slug) ?? null;

  const circle =
    liveCircle(chosen?.slug) ??
    liveCircle(params.circleSlug) ??
    circles.find((entry) => entry.teamId === initialTeamId) ??
    null;

  const settled = circles.length > 0 || membershipsDetails.type !== "unknown";

  return { circle, circles, settled, setCircle: setChosen };
};
