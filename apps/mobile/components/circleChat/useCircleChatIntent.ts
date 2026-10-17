import type { ConversationPaneTarget } from "@/components/circleChat/circleChatPreload";
import type { CircleTeamInput } from "@/components/circlesAll/circleSignals";
import type { CircleChatPreloadSignal } from "./circleChatOpenTarget";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useCallback, useLayoutEffect, useRef } from "react";
import { useCircleChatEnabled } from "@/hooks/useCircleChatFlag";
import { circleBaseJob, circleFeedJob } from "@/lib/prefetch/startup/circleJobs";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { circleChatOpenTarget, isPreloadableChatCircle } from "./circleChatOpenTarget";
import {
  circleChatPrefetchJob,
  conversationPanePrefetchJob,
  dmPrefetchJob,
} from "./circleChatPrefetchJobs";

export const useConversationPaneIntent = () => {
  const intent = usePrefetchIntent();

  return useCallback(
    (target: ConversationPaneTarget) => intent(conversationPanePrefetchJob(target)),
    [intent],
  );
};

export const useDmChatIntent = () => {
  const intent = usePrefetchIntent();

  return useCallback((partnerId: string) => intent(dmPrefetchJob(partnerId)), [intent]);
};

interface CircleOpenSignal extends CircleChatPreloadSignal {
  readonly team: CircleChatPreloadSignal["team"] & Pick<CircleTeamInput, "slug">;
}

export const useCircleOpenIntent = (chatOn: boolean) => {
  const intent = usePrefetchIntent();

  return useCallback(
    (signal: CircleOpenSignal) => {
      const circle = { teamId: signal.teamId, slug: signal.team.slug };

      if (chatOn && isPreloadableChatCircle(signal)) {
        intent(circleBaseJob({ circle, chatOn, priority: "intent" }));
        intent(circleChatPrefetchJob(circleChatOpenTarget(signal)));
        return;
      }
      if (signal.team.kind === "posts")
        intent(circleFeedJob({ circle, chatOn, priority: "intent" }));
    },
    [intent, chatOn],
  );
};

export const useCircleChatIntentById = () => {
  const chatOn = useCircleChatEnabled();
  const preloadOpen = useCircleOpenIntent(chatOn);
  const [memberships] = useQuery(queries.circles.myCircles());
  const latest = useRef(memberships);

  useLayoutEffect(() => {
    latest.current = memberships;
  });

  return useCallback(
    (teamId: string) => {
      const signal = pipe(
        Array.findFirst(latest.current, ({ team }) => team?.id === teamId),
        Option.flatMap((membership) =>
          Option.map(Option.fromNullable(membership.team), (team) => ({
            teamId,
            team,
            membership,
          })),
        ),
      );

      if (Option.isSome(signal)) preloadOpen(signal.value);
    },
    [preloadOpen],
  );
};
