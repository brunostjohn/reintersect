import type { CircleChatReadTarget } from "@/components/circleChat/circleChatPreload";
import type { CirclesAllSignal } from "@/components/circlesAll/types";
import type { AvatarPerson } from "@/lib/prefetch/startup/imageJobs";
import { Array, Option } from "effect";
import { useIsFocused } from "expo-router";
import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { circleChatOpenTarget } from "@/components/circleChat/circleChatOpenTarget";
import { circleChatPrefetchJob } from "@/components/circleChat/circleChatPrefetchJobs";
import { useMyCirclesSynced } from "@/components/circleChat/useMyCirclesSynced";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useStartupIdle } from "@/hooks/useStartupIdle";
import { likelyCircles } from "@/lib/prefetch/circleLikelihood";
import { circleBaseJob } from "@/lib/prefetch/startup/circleJobs";
import { homeImageSources, imagePrefetchJob } from "@/lib/prefetch/startup/imageJobs";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import { circleChatPreloadCircles, nextHeldTargets } from "./circleChatPreloadTargets";

const NO_PEOPLE: ReadonlyArray<AvatarPerson> = [];

interface CircleChatPreloadsOptions {
  readonly circles: ReadonlyArray<CirclesAllSignal>;
  readonly people?: ReadonlyArray<AvatarPerson>;
  readonly chatEnabled: boolean;
  readonly homeReady: boolean;
}

export const useCircleChatPreloads = ({
  circles,
  people = NO_PEOPLE,
  chatEnabled,
  homeReady,
}: CircleChatPreloadsOptions) => {
  const focused = useIsFocused();
  const synced = useMyCirclesSynced();
  const idle = useStartupIdle();
  const headers = useAuthHeaders();
  const { width } = useWindowDimensions();
  const armed = homeReady && idle;
  const chatCircles = armed ? circleChatPreloadCircles({ circles, chatEnabled }) : [];
  const targets = Array.map(chatCircles, (circle) => {
    const target = circleChatOpenTarget(circle);
    return { ...target, landing: synced && target.landing };
  });
  const [held, setHeld] = useState<ReadonlyArray<CircleChatReadTarget>>(targets);
  const next = nextHeldTargets({ focused, held, targets });
  const slugs = new Map(Array.map(circles, ({ teamId, team }) => [teamId, team.slug] as const));
  const images =
    armed && synced
      ? homeImageSources({ circles: likelyCircles(circles), people, headers, width })
      : [];

  if (next !== held) setHeld(next);

  const circleJobs = Array.flatMap(next, (target) => [
    ...Array.fromOption(
      Option.map(Option.fromNullable(slugs.get(target.teamId)), (slug) =>
        circleBaseJob({
          circle: { teamId: target.teamId, slug },
          chatOn: true,
          priority: "likely",
        }),
      ),
    ),
    circleChatPrefetchJob(target, "likely"),
  ]);

  usePrefetch(
    [...circleJobs, ...(Array.isNonEmptyReadonlyArray(images) ? [imagePrefetchJob(images)] : [])],
    armed,
  );
};
