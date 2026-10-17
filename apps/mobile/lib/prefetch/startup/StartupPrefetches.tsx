import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useQueryClient } from "@tanstack/react-query";
import { Array, Duration } from "effect";
import { useEffect } from "react";
import { activityNeedsYouPrefetchJob } from "@/components/activity/activityTabPrefetch";
import { useNow } from "@/components/calls/useNow";
import { buildCircleSignals } from "@/components/circlesAll/circleSignals";
import { circlesAllPrefetchJob } from "@/components/circlesAll/circlesAllPrefetch";
import { dmPersonSeeds } from "@/components/dms/dmPersonSeeds";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { peopleAllPrefetchJob } from "@/components/peopleAll/peopleAllPrefetch";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";
import { useMe } from "@/hooks/useMe";
import { useActiveMemberIds } from "@/lib/member";
import { likelyCircles } from "@/lib/prefetch/circleLikelihood";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import {
  agentFilterCountsJob,
  agentModelsJob,
  agentSuggestionsJob,
  agentsListJob,
} from "./agentJobs";
import { circleBaseJob, circleFeedJob } from "./circleJobs";
import { activitySubjectsJob, notificationsJob } from "./inboxJobs";
import { conversationNudgeSignalsJob } from "./nudgeJobs";
import { likelyPeople, personJob } from "./personJobs";
import { settingsAdminJob } from "./settingsJobs";

export const CIRCLE_PREFETCH_LIMIT = 32;

const CIRCLE_SIGNALS_TICK_MS = Duration.toMillis(Duration.minutes(1));

const NO_UNREAD_COUNTS = {};

const CirclePrefetches = () => {
  const chatFlag = useCircleChatFlag();
  const [memberships] = useQuery(queries.circles.myCircles());
  const [waiting] = useQuery(queries.circles.waitingOnMe());
  const [mentions] = useQuery(queries.circles.myUnreadMentions());
  const now = useNow(CIRCLE_SIGNALS_TICK_MS);
  const chatOn = chatFlag === true;
  const signals = buildCircleSignals({
    memberships,
    waiting,
    mentions,
    unreadCounts: NO_UNREAD_COUNTS,
    chatEnabled: chatOn,
    now,
  });
  const circleJobs = Array.map(
    Array.take(likelyCircles(signals), CIRCLE_PREFETCH_LIMIT),
    ({ teamId, team }) => {
      const options = {
        circle: { teamId, slug: team.slug },
        chatOn,
        priority: "background" as const,
      };

      return chatOn && team.kind === "chat" ? circleBaseJob(options) : circleFeedJob(options);
    },
  );
  const discover = circlesAllPrefetchJob({ signals, now, external: false }, "background");

  usePrefetch([...circleJobs, discover], chatFlag !== undefined);

  return null;
};

const PeoplePrefetches = () => {
  const [people, details] = useQuery(queries.people.myPeople());
  const complete = details.type === "complete";

  useEffect(() => {
    dmPersonSeeds.remember({ people, complete });
  }, [people, complete]);

  usePrefetch([
    ...Array.map(likelyPeople(people), ({ id }) =>
      personJob({ personId: id, priority: "background" }),
    ),
    peopleAllPrefetchJob("background"),
  ]);

  return null;
};

const InboxPrefetches = () => {
  const chatFlag = useCircleChatFlag();

  usePrefetch(
    chatFlag === true
      ? [activityNeedsYouPrefetchJob("likely"), activitySubjectsJob()]
      : [notificationsJob()],
    chatFlag !== undefined,
  );

  return null;
};

const AgentPrefetches = () => {
  const agentsEnabled = useAgentsEnabled() === true;
  const queryClient = useQueryClient();
  const { memberId } = useActiveMemberIds();

  usePrefetch(
    [
      agentsListJob(),
      agentFilterCountsJob(),
      agentModelsJob(queryClient),
      agentSuggestionsJob({ queryClient, memberId }),
    ],
    agentsEnabled,
  );

  return null;
};

const NudgePrefetches = () => {
  usePrefetch([conversationNudgeSignalsJob()]);

  return null;
};

const SettingsPrefetches = () => {
  const { isAdminOrOwner } = useMe();

  usePrefetch([settingsAdminJob()], isAdminOrOwner);

  return null;
};

export const StartupPrefetches = () => (
  <>
    <InboxPrefetches />
    <AgentPrefetches />
    <CirclePrefetches />
    <PeoplePrefetches />
    <NudgePrefetches />
    <SettingsPrefetches />
  </>
);
