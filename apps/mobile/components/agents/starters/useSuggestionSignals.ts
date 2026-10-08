import type { StarterEntities, StarterPost, UnfinishedConversationRow } from "./types";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { JsonContentSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { isGenerationActive } from "@reintersect/zero/mutations";
import { useQuery } from "@tanstack/react-query";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { useState } from "react";
import { conversationHasUnread } from "@/components/agents/agentConversationMeta";
import { dev } from "@/lib/constants";
import { eq } from "@/lib/effect/client";
import { AgentsRPCClient } from "@/lib/effect/rpc";
import { useActiveMemberIds } from "@/lib/member";
import { posthog } from "@/lib/posthog";
import { startOfLocalDay } from "./localDate";
import { CONTINUITY_WINDOW, isOpenPullRequestState } from "./rankConversations";

const POST_HYDRATION_LIMIT = 20;
const RECENT_SEARCHES_LIMIT = 10;
const RECENT_ACTIVITY_STALE_TIME_MS = 60_000;
const CODING_REPOSITORIES_STALE_TIME_MS = 10 * 60_000;
const CODING_AGENT_FLAG = "vercel-sandbox-coding-agent";
const SUGGESTION_QUERY_OPTIONS = { ttl: "2m" } as const;

const listRecentActivity = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.ListRecentActivity();
});

const listCodingRepositories = Effect.fnUntraced(function* () {
  const client = yield* AgentsRPCClient;
  return yield* client.ListCodingRepositories();
});

type RecentActivityEntry = Effect.Effect.Success<
  ReturnType<typeof listRecentActivity>
>["entries"][number];

const activityPostId = (entry: RecentActivityEntry) =>
  entry.kind === "postCreated" ||
  entry.kind === "postEdited" ||
  entry.kind === "postViewed" ||
  entry.kind === "replyCreated"
    ? Option.some(entry.postId)
    : Option.none();

const decodePostTitle = Schema.decodeUnknownOption(JsonContentSchema);

const zeroSettled = (details: { type: string }) => details.type !== "unknown";

const useCodingEnabled = () => {
  const flag = useFeatureFlagResult(CODING_AGENT_FLAG, posthog);

  return dev || (flag?.variant ?? flag?.enabled) === true;
};

export const useSuggestionSignals = () => {
  const { memberId, orgId } = useActiveMemberIds();
  const [since] = useState(
    () => startOfLocalDay(Date.now()) - Duration.toMillis(CONTINUITY_WINDOW),
  );
  const [unfinished, unfinishedDetails] = useZeroQuery(
    queries.ai.unfinishedConversations({ since }),
    SUGGESTION_QUERY_OPTIONS,
  );
  const [favourites] = useZeroQuery(queries.favourites.mine(), SUGGESTION_QUERY_OPTIONS);
  const [unread, unreadDetails] = useZeroQuery(
    queries.posts.myUnreadActivity(),
    SUGGESTION_QUERY_OPTIONS,
  );
  const [decisions, decisionsDetails] = useZeroQuery(
    queries.posts.myActionOwnerDecisions(),
    SUGGESTION_QUERY_OPTIONS,
  );
  const [searches, searchesDetails] = useZeroQuery(
    queries.searches({ limit: RECENT_SEARCHES_LIMIT }),
    SUGGESTION_QUERY_OPTIONS,
  );
  const [circles, circlesDetails] = useZeroQuery(
    queries.circles.myCircles(),
    SUGGESTION_QUERY_OPTIONS,
  );
  const [integrations, integrationsDetails] = useZeroQuery(
    queries.integrations.workspaceIntegrations({}),
    SUGGESTION_QUERY_OPTIONS,
  );
  const recentActivity = useQuery(
    eq.queryOptions({
      queryKey: ["agents", "recent-activity", memberId],
      queryFn: listRecentActivity,
      staleTime: RECENT_ACTIVITY_STALE_TIME_MS,
    }),
  );
  const codingEnabled = useCodingEnabled();
  const githubConnected = integrations.some(
    (row) => row.provider === "Github" && row.status === "Active",
  );
  const repositoriesEnabled = codingEnabled && githubConnected;
  const repositories = useQuery(
    eq.queryOptions({
      queryKey: ["agents", "coding-repositories", orgId],
      queryFn: listCodingRepositories,
      staleTime: CODING_REPOSITORIES_STALE_TIME_MS,
      enabled: repositoriesEnabled,
    }),
  );

  const activityPostIds = Array.dedupe(
    Array.filterMap(recentActivity.data?.entries ?? [], activityPostId),
  );
  const unreadPostIds = Array.dedupe(unread.map((row) => row.postId));
  const unreadTeamIds = new Set(
    Array.filterMap(unread, (row) => Option.fromNullable(row.teamMember?.teamId)),
  );
  const hydrationPostIds = Array.take(
    Array.dedupe([...unreadPostIds, ...activityPostIds]),
    POST_HYDRATION_LIMIT,
  );
  const [posts, postsDetails] = useZeroQuery(
    hydrationPostIds.length === 0 ? undefined : queries.posts.recent({ postIds: hydrationPostIds }),
    SUGGESTION_QUERY_OPTIONS,
  );
  const postById = new Map(
    Array.filterMap(posts ?? [], (post) =>
      pipe(
        decodePostTitle(post.title),
        Option.map((content) => plainTextFromContent(content)),
        Option.filter((title) => title.length > 0),
        Option.map((title): readonly [string, StarterPost] => [
          post.id,
          { postId: post.id, title, circleName: post.team?.name ?? null },
        ]),
      ),
    ),
  );
  const postsFor = (ids: ReadonlyArray<string>) =>
    Array.filterMap(ids, (id) => Option.fromNullable(postById.get(id)));

  const conversations = Array.filterMap(unfinished, (participant) =>
    Option.map(Option.fromNullable(participant.conversation), (conversation) => ({
      conversation,
      lastParticipatedAt: participant.lastParticipatedAt,
    })),
  );

  const candidates = conversations.map(
    ({ conversation, lastParticipatedAt }): UnfinishedConversationRow => {
      const isRunning = isGenerationActive(conversation, Date.now());

      return {
        id: conversation.id,
        title: conversation.title ?? null,
        lastMessageAt: conversation.lastMessageAt,
        lastParticipatedAt,
        hasError: conversation.hasError,
        isRunning,
        todos: conversation.todos,
        hasUnreadReply: conversationHasUnread(conversation, isRunning),
        repositories: (conversation.codingSandbox?.repositories ?? []).map((repository) => ({
          owner: repository.owner,
          name: repository.name,
          branchName: repository.branchName ?? null,
          pullRequestNumber: repository.pullRequestNumber ?? null,
          pullRequestUrl: repository.pullRequestUrl ?? null,
          pullRequestState: repository.pullRequestState ?? null,
        })),
      };
    },
  );

  const openedRepositoryIds = new Set(
    conversations.flatMap(({ conversation }) =>
      (conversation.codingSandbox?.repositories ?? []).map(
        (repository) => repository.githubRepositoryId,
      ),
    ),
  );

  const openPullRequests = conversations.flatMap(({ conversation }) =>
    Array.filterMap(conversation.codingSandbox?.repositories ?? [], (repository) =>
      repository.pullRequestNumber !== null && isOpenPullRequestState(repository.pullRequestState)
        ? Option.some({
            fullName: `${repository.owner}/${repository.name}`,
            number: repository.pullRequestNumber,
          })
        : Option.none(),
    ),
  );

  const entities: StarterEntities = {
    circles: Array.filterMap(circles, (membership) =>
      Option.map(Option.fromNullable(membership.team), (team) => ({
        id: team.id,
        name: team.name,
        hasUnread: unreadTeamIds.has(team.id),
      })),
    ),
    unreadPosts: postsFor(unreadPostIds),
    recentPosts: postsFor(activityPostIds),
    actionOwnerDecisions: Array.filterMap(decisions, (participant) =>
      pipe(
        Option.fromNullable(participant.decision),
        Option.flatMap((decision) =>
          Option.map(Option.fromNullable(decision.currentForPost), (post) => ({
            postId: post.id,
            title: decision.titleText,
          })),
        ),
      ),
    ),
    recentSearches: Array.dedupe(
      searches.map((search) => search.query.trim()).filter((query) => query.length > 0),
    ),
    repositories: (repositories.data?.repositories ?? []).map((repository) => ({
      repositoryId: repository.repositoryId,
      fullName: repository.fullName,
      openedBefore: openedRepositoryIds.has(repository.repositoryId),
    })),
    openPullRequests,
    codingEnabled,
  };

  const startersSettled =
    !(recentActivity.isPending || (repositoriesEnabled && repositories.isPending)) &&
    (hydrationPostIds.length === 0 || zeroSettled(postsDetails)) &&
    [unreadDetails, decisionsDetails, searchesDetails, circlesDetails, integrationsDetails].every(
      zeroSettled,
    );

  return {
    entities,
    candidates,
    favouriteIds: new Set(
      Array.filterMap(favourites, (favourite) =>
        Option.fromNullable(favourite.memberAgentConversationId),
      ),
    ),
    codingEnabled,
    githubConnected,
    continuityReady: unfinishedDetails.type === "complete",
    startersSettled,
  };
};
