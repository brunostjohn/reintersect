import type { QueryResultType } from "@reintersect/database/zero";
import type { RecentActivityEntry } from "@reintersect/effect/services";
import type {
  StarterEntities,
  StarterPost,
  StarterPullRequest,
  UnfinishedConversationRow,
} from "./engine";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { conversationTitleLabel } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { conversationTurnState } from "@reintersect/zero/helpers";
import { createQuery } from "@tanstack/svelte-query";
import { Array, Duration, Option, pipe, Schema } from "effect";
import { hasUnreadResponse } from "$lib/components/agents/hooks/unreadResponse";
import { isConversationGenerating } from "$lib/components/agents/model";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";
import { dev } from "$lib/constants";
import { useFeatureFlag, usePosthogIdentified } from "$lib/hooks";
import { useAgentNoun } from "$lib/preferences";
import { CONTINUITY_WINDOW, isOpenPullRequestState, startOfLocalDay } from "./engine";
import { codingRepositoriesQueryOptions, recentActivityQueryOptions } from "./suggestionQueries";

export const POST_HYDRATION_LIMIT = 20;
export const RECENT_SEARCHES_LIMIT = 10;

const SUGGESTION_QUERY_OPTIONS = { ttl: "2m" } as const;

type UnfinishedParticipantRow = QueryResultType<typeof queries.ai.unfinishedConversations>[number];
export type UnfinishedConversation = NonNullable<UnfinishedParticipantRow["conversation"]>;

const activityPostId = (entry: RecentActivityEntry) =>
  entry.kind === "postCreated" ||
  entry.kind === "postEdited" ||
  entry.kind === "postViewed" ||
  entry.kind === "replyCreated"
    ? Option.some(entry.postId)
    : Option.none();

class SuggestionSignals {
  readonly #auth = useAuthContext();
  readonly #agentNoun = useAgentNoun();
  readonly #identified = usePosthogIdentified();
  readonly #codingFlag = useFeatureFlag(
    () => "vercel-sandbox-coding-agent",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  readonly #since = startOfLocalDay(Date.now()) - Duration.toMillis(CONTINUITY_WINDOW);

  readonly #unfinished = useZeroQuery(
    () => queries.ai.unfinishedConversations({ since: this.#since }),
    SUGGESTION_QUERY_OPTIONS,
  );
  readonly #favourites = useZeroQuery(() => queries.favourites.mine(), SUGGESTION_QUERY_OPTIONS);
  readonly #unread = useZeroQuery(() => queries.posts.myUnreadActivity(), SUGGESTION_QUERY_OPTIONS);
  readonly #decisions = useZeroQuery(
    () => queries.posts.myActionOwnerDecisions(),
    SUGGESTION_QUERY_OPTIONS,
  );
  readonly #searches = useZeroQuery(
    () => queries.searches({ limit: RECENT_SEARCHES_LIMIT }),
    SUGGESTION_QUERY_OPTIONS,
  );
  readonly #circles = useZeroQuery(() => queries.circles.myCircles(), SUGGESTION_QUERY_OPTIONS);
  readonly #workspaceIntegrations = useZeroQuery(
    () => queries.integrations.workspaceIntegrations({}),
    SUGGESTION_QUERY_OPTIONS,
  );

  readonly #recentActivity = createQuery(() => recentActivityQueryOptions(this.#auth.memberId));

  readonly #codingEnabled = $derived(
    (dev || (this.#identified.current && this.#codingFlag.flagResolved)) &&
      this.#codingFlag.flagValue === true,
  );
  readonly #githubConnected = $derived(
    (this.#workspaceIntegrations.current ?? []).some(
      (row) => row.provider === "Github" && row.status === "Active",
    ),
  );
  readonly #repositoriesEnabled = $derived(this.#codingEnabled && this.#githubConnected);

  readonly #repositories = createQuery(() => ({
    ...codingRepositoriesQueryOptions(this.#auth.orgId),
    enabled: this.#repositoriesEnabled,
  }));

  readonly #activityEntries = $derived(this.#recentActivity.data?.entries ?? []);
  readonly #activityPostIds = $derived(
    Array.dedupe(Array.filterMap(this.#activityEntries, activityPostId)),
  );

  readonly #unreadRows = $derived(this.#unread.current ?? []);
  readonly #unreadPostIds = $derived(Array.dedupe(this.#unreadRows.map((row) => row.postId)));
  readonly #unreadTeamIds = $derived(
    new Set(
      Array.filterMap(this.#unreadRows, (row) => Option.fromNullable(row.teamMember?.teamId)),
    ),
  );

  readonly #hydrationPostIds = $derived(
    Array.take(
      Array.dedupe([...this.#unreadPostIds, ...this.#activityPostIds]),
      POST_HYDRATION_LIMIT,
    ),
  );
  readonly #posts = useZeroQuery(
    () =>
      this.#hydrationPostIds.length === 0
        ? undefined
        : queries.posts.recent({ postIds: this.#hydrationPostIds }),
    SUGGESTION_QUERY_OPTIONS,
  );
  readonly #postById = $derived(
    new Map(
      Array.filterMap(this.#posts.current ?? [], (post) =>
        pipe(
          Schema.decodeUnknownOption(JsonContentSchema)(post.title),
          Option.map((title) =>
            conversationTitleLabel({ title, aiGeneratedTitle: post.aiGeneratedTitle }, ""),
          ),
          Option.filter((title) => title.length > 0),
          Option.map((title): readonly [string, StarterPost] => [
            post.id,
            { postId: post.id, title, circleName: post.team?.name ?? null },
          ]),
        ),
      ),
    ),
  );

  readonly #conversations = $derived(
    Array.filterMap(this.#unfinished.current ?? [], (participant) =>
      Option.fromNullable(participant.conversation).pipe(
        Option.map((conversation) => ({
          conversation,
          lastParticipatedAt: participant.lastParticipatedAt,
        })),
      ),
    ),
  );

  readonly #conversationById = $derived(
    new Map(this.#conversations.map(({ conversation }) => [conversation.id, conversation])),
  );

  readonly #candidates = $derived(
    this.#conversations.map(({ conversation, lastParticipatedAt }): UnfinishedConversationRow => {
      const turn = conversationTurnState(conversation);
      const isRunning = isConversationGenerating(turn);

      return {
        id: conversation.id,
        title: conversation.title ?? null,
        lastMessageAt: conversation.lastMessageAt,
        lastParticipatedAt,
        hasError: turn.hasError,
        isRunning,
        todos: turn.todos,
        hasUnreadReply: hasUnreadResponse({
          lastReadAt: conversation.readStates?.lastReadAt ?? 0,
          markedUnreadAt: conversation.readStates?.markedUnreadAt ?? null,
          lastRespondedAt: conversation.lastRespondedAt ?? 0,
          isStreaming: isRunning,
        }),
        repositories: (conversation.codingSandbox?.repositories ?? []).map((repository) => ({
          owner: repository.owner,
          name: repository.name,
          branchName: repository.branchName ?? null,
          pullRequestNumber: repository.pullRequestNumber ?? null,
          pullRequestUrl: repository.pullRequestUrl ?? null,
          pullRequestState: repository.pullRequestState ?? null,
        })),
      };
    }),
  );

  readonly #openedRepositoryIds = $derived(
    new Set(
      this.#conversations.flatMap(({ conversation }) =>
        (conversation.codingSandbox?.repositories ?? []).map(
          (repository) => repository.githubRepositoryId,
        ),
      ),
    ),
  );

  readonly #openPullRequests = $derived(
    this.#conversations.flatMap(({ conversation }) =>
      Array.filterMap(
        conversation.codingSandbox?.repositories ?? [],
        (repository): Option.Option<StarterPullRequest & { conversationId: string }> =>
          repository.pullRequestNumber !== null &&
          isOpenPullRequestState(repository.pullRequestState)
            ? Option.some({
                fullName: `${repository.owner}/${repository.name}`,
                number: repository.pullRequestNumber,
                conversationId: conversation.id,
              })
            : Option.none(),
      ),
    ),
  );

  readonly #favouriteIds = $derived(
    new Set(
      Array.filterMap(this.#favourites.current ?? [], (favourite) =>
        Option.fromNullable(favourite.memberAgentConversationId),
      ),
    ),
  );

  readonly #entities = $derived.by((): StarterEntities => {
    const postsFor = (ids: ReadonlyArray<string>) =>
      Array.filterMap(
        ids,
        (id): Option.Option<StarterPost> => Option.fromNullable(this.#postById.get(id)),
      );

    return {
      circles: Array.filterMap(this.#circles.current ?? [], (membership) =>
        Option.fromNullable(membership.team).pipe(
          Option.map((team) => ({
            id: team.id,
            name: team.name,
            hasUnread: this.#unreadTeamIds.has(team.id),
          })),
        ),
      ),
      unreadPosts: postsFor(this.#unreadPostIds),
      recentPosts: postsFor(this.#activityPostIds),
      recentPeople: [],
      actionOwnerDecisions: Array.filterMap(this.#decisions.current ?? [], (participant) =>
        pipe(
          Option.fromNullable(participant.decision),
          Option.flatMap((decision) =>
            Option.fromNullable(decision.currentForPost).pipe(
              Option.map((post) => ({ postId: post.id, title: decision.titleText })),
            ),
          ),
        ),
      ),
      recentSearches: Array.dedupe(
        (this.#searches.current ?? [])
          .map((search) => search.query.trim())
          .filter((query) => query.length > 0),
      ),
      repositories: (this.#repositories.data?.repositories ?? []).map((repository) => ({
        repositoryId: repository.repositoryId,
        fullName: repository.fullName,
        openedBefore: this.#openedRepositoryIds.has(repository.repositoryId),
      })),
      openPullRequests: this.#openPullRequests,
      codingEnabled: this.#codingEnabled,
      agentNoun: this.#agentNoun.lower,
    };
  });

  readonly #zeroSettled = (query: { complete: boolean; error: unknown }) =>
    query.complete || query.error !== undefined;

  readonly #continuityReady = $derived(
    this.#unfinished.complete && this.#unfinished.error === undefined,
  );
  readonly #startersSettled = $derived(
    !(
      this.#recentActivity.isPending ||
      (this.#repositoriesEnabled && this.#repositories.isPending)
    ) &&
      (this.#hydrationPostIds.length === 0 || this.#zeroSettled(this.#posts)) &&
      this.#zeroSettled(this.#unread) &&
      this.#zeroSettled(this.#decisions) &&
      this.#zeroSettled(this.#searches) &&
      this.#zeroSettled(this.#circles) &&
      this.#zeroSettled(this.#workspaceIntegrations),
  );

  get entities() {
    return this.#entities;
  }

  get candidates() {
    return this.#candidates;
  }

  get conversationById() {
    return this.#conversationById;
  }

  get favouriteIds() {
    return this.#favouriteIds;
  }

  get codingEnabled() {
    return this.#codingEnabled;
  }

  get githubConnected() {
    return this.#githubConnected;
  }

  get continuityReady() {
    return this.#continuityReady;
  }

  get startersSettled() {
    return this.#startersSettled;
  }
}

export const useSuggestionSignals = () => new SuggestionSignals();
