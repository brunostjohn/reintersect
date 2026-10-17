import type { CircleChatPreloadSignal } from "@/components/circleChat/circleChatOpenTarget";
import type { CirclesAllSignal } from "@/components/circlesAll/types";
import type { Favourite } from "@/components/home/HomeFavouriteRow";
import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import type { HomeAppItem, HomeListSection } from "./types";
import type { UpcomingEntry } from "./upcomingCalls";
import { Array, Match, Option } from "effect";
import {
  circleChatOpenTarget,
  isPreloadableChatCircle,
} from "@/components/circleChat/circleChatOpenTarget";
import {
  circleChatPrefetchJob,
  dmPrefetchJob,
} from "@/components/circleChat/circleChatPrefetchJobs";
import { circlesAllPrefetchJob } from "@/components/circlesAll/circlesAllPrefetch";
import { peopleAllPrefetchJob } from "@/components/peopleAll/peopleAllPrefetch";
import {
  conversationPrefetchJob,
  conversationSurfaceOf,
} from "@/components/posts/conversationPrefetch";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { pairPartnerId } from "./upcomingCalls";

export interface HomePrefetchContext {
  readonly chatEnabled: boolean;
  readonly myMemberId: string;
  readonly circleSignals: ReadonlyArray<CirclesAllSignal>;
  readonly now: number;
}

export interface HomeJobOptions {
  readonly context: HomePrefetchContext;
  readonly priority: PrefetchPriority;
}

export const homeCircleChatJob = (
  signal: CircleChatPreloadSignal,
  { context, priority }: HomeJobOptions,
) =>
  context.chatEnabled && isPreloadableChatCircle(signal)
    ? circleChatPrefetchJob(circleChatOpenTarget(signal), priority)
    : null;

export interface HomeConversationTarget {
  readonly postId: string;
  readonly teamId: string | undefined;
  readonly replyId?: string;
}

export const homeConversationJob = (
  { postId, teamId, replyId }: HomeConversationTarget,
  { context, priority }: HomeJobOptions,
) =>
  conversationPrefetchJob(
    {
      postId,
      teamId,
      replyId,
      surface: conversationSurfaceOf({
        chatEnabled: context.chatEnabled,
        team: Option.getOrUndefined(
          Option.map(
            Array.findFirst(context.circleSignals, (signal) => signal.teamId === teamId),
            ({ team }) => team,
          ),
        ),
      }),
    },
    priority,
  );

const favouriteJob = (
  { team, person, memberAgentConversation }: Favourite,
  job: HomeJobOptions,
) => {
  if (team?.teamMembers) {
    return homeCircleChatJob({ teamId: team.id, team, membership: team.teamMembers }, job);
  }
  if (person?.user) return dmPrefetchJob(person.id, job.priority);
  if (memberAgentConversation) {
    return agentConversationPrefetchJob(
      {
        conversationId: memberAgentConversation.id,
        conversationType: memberAgentConversation.conversationType,
      },
      job.priority,
    );
  }

  return null;
};

export const homeCallJob = (entry: UpcomingEntry, job: HomeJobOptions) => {
  if (entry.kind === "pair") {
    return dmPrefetchJob(pairPartnerId(entry.call, job.context.myMemberId), job.priority);
  }

  return entry.call.postId === null
    ? null
    : homeConversationJob({ postId: entry.call.postId, teamId: entry.call.team?.id }, job);
};

export const homeSeeMoreJob = (section: HomeListSection, { context, priority }: HomeJobOptions) =>
  section === "people"
    ? peopleAllPrefetchJob(priority)
    : circlesAllPrefetchJob(
        { signals: context.circleSignals, now: context.now, external: section === "external" },
        priority,
      );

export const homeItemPrefetchJob = (item: HomeAppItem, job: HomeJobOptions): PrefetchJob | null =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ signal }) => homeCircleChatJob(signal, job),
      peek: ({ signal }) => homeCircleChatJob(signal, job),
      person: ({ signal }) => dmPrefetchJob(signal.personId, job.priority),
      favourite: ({ favourite }) => favouriteJob(favourite, job),
      call: ({ entry }) => homeCallJob(entry, job),
      seeMore: ({ section }) => homeSeeMoreJob(section, job),
      block: () => null,
      header: () => null,
      favouriteReorder: () => null,
      callsMore: () => null,
      add: () => null,
      error: () => null,
      empty: () => null,
    }),
  );
