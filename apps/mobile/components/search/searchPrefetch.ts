import type { MyCirclesResult } from "@reintersect/zero";
import type { RecentTarget } from "@/components/search/recentTargets";
import type { SearchConversationTarget, SearchListItem } from "@/components/search/types";
import type { PrefetchJob, PrefetchPriority } from "@/lib/prefetch/types";
import { Array, Match, Option, pipe } from "effect";
import {
  circleChatOpenTarget,
  isPreloadableChatCircle,
} from "@/components/circleChat/circleChatOpenTarget";
import {
  circleChatPrefetchJob,
  dmPrefetchJob,
} from "@/components/circleChat/circleChatPrefetchJobs";
import {
  conversationPrefetchJob,
  conversationSurfaceOf,
} from "@/components/posts/conversationPrefetch";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";

export interface SearchPrefetchLookup {
  readonly chatEnabled: boolean;
  readonly memberships: MyCirclesResult;
}

interface SearchJobOptions {
  readonly lookup: SearchPrefetchLookup;
  readonly priority: PrefetchPriority;
}

const teamOf = (teamId: string | undefined, { memberships }: SearchPrefetchLookup) =>
  pipe(
    Array.findFirst(memberships, ({ team }) => team?.id === teamId),
    Option.flatMap((membership) =>
      Option.map(Option.fromNullable(membership.team), (team) => ({ team, membership })),
    ),
  );

export const searchCircleJob = (teamId: string, { lookup, priority }: SearchJobOptions) =>
  lookup.chatEnabled
    ? pipe(
        teamOf(teamId, lookup),
        Option.map(({ team, membership }) => ({ teamId, team, membership })),
        Option.filter(isPreloadableChatCircle),
        Option.map((signal) => circleChatPrefetchJob(circleChatOpenTarget(signal), priority)),
        Option.getOrNull,
      )
    : null;

export const searchConversationJob = (
  { postId, teamId, replyId }: SearchConversationTarget,
  { lookup, priority }: SearchJobOptions,
) =>
  conversationPrefetchJob(
    {
      postId,
      teamId,
      replyId,
      surface: conversationSurfaceOf({
        chatEnabled: lookup.chatEnabled,
        team: Option.getOrUndefined(Option.map(teamOf(teamId, lookup), ({ team }) => team)),
      }),
    },
    priority,
  );

const recentJob = (target: RecentTarget, options: SearchJobOptions) => {
  if (target.circleId !== undefined) return searchCircleJob(target.circleId, options);
  if (target.personId !== undefined) return dmPrefetchJob(target.personId, options.priority);
  if (target.conversation !== undefined) {
    return searchConversationJob(target.conversation, options);
  }

  return target.agentId === undefined
    ? null
    : agentConversationPrefetchJob({ conversationId: target.agentId }, options.priority);
};

export const searchItemPrefetchJob = (
  item: SearchListItem,
  options: SearchJobOptions,
): PrefetchJob | null =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ hit }) => searchCircleJob(hit.id, options),
      person: ({ hit }) => dmPrefetchJob(hit.id, options.priority),
      post: ({ hit }) => searchConversationJob({ postId: hit.id, teamId: hit.teamId }, options),
      reply: ({ hit }) =>
        searchConversationJob({ postId: hit.postId, teamId: hit.teamId, replyId: hit.id }, options),
      importedMessage: ({ hit }) =>
        hit.postId === undefined
          ? null
          : searchConversationJob({ postId: hit.postId, teamId: hit.teamId }, options),
      decision: ({ hit }) =>
        searchConversationJob({ postId: hit.postId, teamId: hit.teamId }, options),
      agentChat: ({ hit }) =>
        agentConversationPrefetchJob({ conversationId: hit.id }, options.priority),
      recent: ({ target }) => recentJob(target, options),
      sectionHeader: () => null,
      file: () => null,
      call: () => null,
      link: () => null,
      recentsTop: () => null,
      action: () => null,
      noMatches: () => null,
      error: () => null,
    }),
  );
