import type { QueryResultType } from "@reintersect/database/zero";
import type { ActorIdentitySource } from "@reintersect/effect/clientUtils";
import type { AssetKind } from "@reintersect/effect/types";
import type {
  AgentConversationSearchResult,
  CircleSearchResult,
  DecisionSearchResult,
  FileSearchResult,
  MemberSearchResult,
  PostSearchResult,
  SearchAuthor,
  SearchCategory,
  SearchResult,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationHasByline, hasActorIdentitySource } from "@reintersect/effect/clientUtils";
import { filePreviewKind } from "@reintersect/effect/types";
import { queries } from "@reintersect/zero";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Match, Option } from "effect";
import { Debounced } from "runed";
import { useZeroQuery } from "$lib/components/zero";
import { conversationRowTitle } from "$lib/conversationTitle";
import { actorAvatarUrl, actorIdentity } from "$lib/identity/actorIdentity";
import { toolkitLogoUrl } from "$lib/utils";
import { categoryIncludesKind } from "./categories";
import { compareMatches, createMatchIndex, type MatchIndex } from "./fuzzyMatch";
import { AGENT_CHAT_CONTEXT, UNTITLED_AGENT_CONVERSATION } from "./hitAdapters";
import { KEYWORD_DEBOUNCE_MS } from "./meiliQueries";
import { resultKey } from "./types";

export type PersonRow = QueryResultType<typeof queries.people.myPeople>[number];
export type CircleMembershipRow = QueryResultType<typeof queries.circles.myCircles>[number];

export interface ZeroInstantSourceOptions {
  query: () => string;
  category: () => SearchCategory;
  agentsEnabled: () => boolean;
  people: () => readonly PersonRow[];
  circles: () => readonly CircleMembershipRow[];
}

interface CircleSource {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string;
  readonly description?: string | null;
}

interface PostSource {
  readonly id: string;
  readonly teamId: string;
  readonly title?: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly team?: CircleSource;
  readonly author?: ActorIdentitySource;
}

interface DecisionSource {
  readonly id: string;
  readonly postId: string;
  readonly titleText: string;
  readonly summaryText: string;
}

interface DecisionResultOptions {
  decision: DecisionSource;
  teamId: string;
  team?: CircleSource;
}

interface MemberSource {
  readonly id: string;
  readonly subtitle: string | null;
  readonly user?: { readonly name: string };
}

interface AgentConversationSource {
  readonly id: string;
  readonly title: string | null;
  readonly lastMessageAt: number | null;
}

interface FileSource {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly agentConversationId: string | null;
  readonly uploadLocation?: string | null;
  readonly locationId?: string | null;
}

interface FilePostSource {
  readonly id: string;
  readonly team?: CircleSource;
}

export const ZERO_MIN_QUERY_LENGTH = 2;
export const ZERO_POST_LIMIT = 8;
export const ZERO_DECISION_LIMIT = 6;
export const ZERO_AGENT_CONVERSATION_LIMIT = 8;
export const ZERO_LOCAL_LIMIT = 8;
export const ZERO_TITLE_QUERY_OPTIONS = { ttl: "5s" } as const;

const UNTITLED_POST = m.common_labels_untitled_conversation();

const searchAuthorOf = (author: ActorIdentitySource | undefined) =>
  Option.fromNullable(author).pipe(
    Option.filter(hasActorIdentitySource),
    Option.map((source) =>
      Match.value(actorIdentity(source, { fallbackId: source.id })).pipe(
        Match.when({ kind: "member" }, (member): SearchAuthor | null => {
          if (member.name === undefined) return null;

          return {
            kind: "member",
            name: member.name,
            avatarUrl: member.user?.image ?? null,
          };
        }),
        Match.when(
          { kind: "app" },
          (app): SearchAuthor => ({
            kind: "app",
            name: app.name,
            avatarUrl: actorAvatarUrl(app.avatar, toolkitLogoUrl) ?? null,
          }),
        ),
        Match.when({ kind: "imported" }, (person): SearchAuthor | null => {
          if (person.name === undefined) return null;

          return {
            kind: "imported",
            name: person.name,
            avatarUrl: actorAvatarUrl(person.avatar, toolkitLogoUrl) ?? null,
          };
        }),
        Match.when(
          { kind: "external" },
          (person): SearchAuthor => ({
            kind: "external",
            name: person.name,
            avatarUrl: person.avatar.kind === "image" ? person.avatar.url : null,
            workspaceName: person.workspaceName,
            peerKind: person.peerKind,
          }),
        ),
        Match.when(
          { kind: "agent" },
          (agent): SearchAuthor => ({ kind: "agent", name: agent.name, avatarUrl: null }),
        ),
        Match.exhaustive,
      ),
    ),
    Option.getOrNull,
  );

const postTitleOf = (post: PostSource) =>
  Option.getOrElse(conversationRowTitle(post), () => UNTITLED_POST);

export const postResultOf = (post: PostSource): PostSearchResult => {
  const derived = !conversationHasByline(post.author?.kind);

  return {
    key: resultKey("post", post.id),
    kind: "post",
    id: post.id,
    title: postTitleOf(post),
    context: post.team?.name ?? "",
    teamId: post.teamId,
    circleSlug: post.team?.slug ?? "",
    circleEmoji: post.team?.emoji ?? null,
    circleName: post.team?.name ?? "",
    author: derived ? null : searchAuthorOf(post.author),
    derived,
  };
};

export const decisionResultOf = ({
  decision,
  team,
  teamId,
}: DecisionResultOptions): DecisionSearchResult => ({
  key: resultKey("decision", decision.postId),
  kind: "decision",
  id: decision.postId,
  title: decision.titleText,
  context: team?.name ?? "",
  teamId,
  postId: decision.postId,
  decisionId: decision.id,
  circleSlug: team?.slug ?? "",
  circleName: team?.name ?? "",
});

export const decisionResultOfPost = (post: PostSource): DecisionSearchResult => ({
  key: resultKey("decision", post.id),
  kind: "decision",
  id: post.id,
  title: postTitleOf(post),
  context: post.team?.name ?? "",
  teamId: post.teamId,
  postId: post.id,
  circleSlug: post.team?.slug ?? "",
  circleName: post.team?.name ?? "",
});

export const memberResultOf = (member: MemberSource): MemberSearchResult => ({
  key: resultKey("member", member.id),
  kind: "member",
  id: member.id,
  title: member.user?.name ?? "",
  context: member.subtitle ?? "",
  subtitle: member.subtitle,
});

export const circleResultOf = (circle: CircleSource): CircleSearchResult => ({
  key: resultKey("circle", circle.id),
  kind: "circle",
  id: circle.id,
  title: circle.name,
  context: circle.description ?? "",
  slug: circle.slug,
  emoji: circle.emoji,
});

export const agentConversationResultOf = (
  conversation: AgentConversationSource,
): AgentConversationSearchResult => ({
  key: resultKey("agentConversation", conversation.id),
  kind: "agentConversation",
  id: conversation.id,
  title: conversation.title || UNTITLED_AGENT_CONVERSATION,
  context: AGENT_CHAT_CONTEXT,
  lastMessageAt: conversation.lastMessageAt,
});

const assetKindOf = ({ fileName, mimeType }: FileSource): AssetKind => {
  const kind = filePreviewKind({ fileName, mimeType });

  return kind === "other" && mimeType.toLowerCase().startsWith("video/") ? "video" : kind;
};

export const fileResultOf = (
  file: FileSource,
  post: FilePostSource | undefined,
): FileSearchResult | null => {
  const team = file.agentConversationId ? undefined : post?.team;
  const postId = team ? post?.id : undefined;
  const conversationId = file.agentConversationId ?? undefined;
  const commentId =
    file.uploadLocation === "Comment" && file.locationId ? file.locationId : undefined;

  if (!(postId || conversationId)) return null;

  return {
    key: resultKey("file", file.id),
    kind: "file",
    id: file.id,
    title: file.fileName,
    context: team?.name ?? AGENT_CHAT_CONTEXT,
    mimeType: file.mimeType,
    assetKind: assetKindOf(file),
    caption: null,
    postId,
    commentId,
    conversationId,
    circleSlug: team?.slug,
    circleName: team?.name,
  };
};

const topMatches = <Row>(index: MatchIndex<Row>, query: string) =>
  index
    .search(query)
    .toSorted(compareMatches)
    .slice(0, ZERO_LOCAL_LIMIT)
    .map(({ item }) => item);

export const createPeopleIndex = (people: readonly PersonRow[]) =>
  createMatchIndex(people, (person) => ({
    title: person.user?.name ?? "",
    aliases: person.subtitle ? [person.subtitle] : [],
  }));

export const createCircleIndex = (circles: readonly CircleMembershipRow[]) =>
  createMatchIndex(
    circles.flatMap(({ team }) => (team ? [team] : [])),
    (team) => ({ title: team.name, aliases: [team.slug] }),
  );

export const createZeroInstantSource = (options: ZeroInstantSourceOptions) => {
  const query = $derived(options.query().trim());
  const debouncedTerm = new Debounced(() => query, KEYWORD_DEBOUNCE_MS);
  const term = $derived(debouncedTerm.current);
  const searching = $derived(query.length >= ZERO_MIN_QUERY_LENGTH);
  const titleSearching = $derived(
    searching &&
      term.length >= ZERO_MIN_QUERY_LENGTH &&
      term.length <= SEARCH_TERM_MAX_LENGTH &&
      query.length <= SEARCH_TERM_MAX_LENGTH,
  );
  const wants = (kind: Parameters<typeof categoryIncludesKind>[1]) =>
    categoryIncludesKind(options.category(), kind);
  const wantsPosts = $derived(titleSearching && wants("post"));
  const wantsDecisions = $derived(titleSearching && wants("decision"));
  const wantsAgentConversations = $derived(
    titleSearching && wants("agentConversation") && options.agentsEnabled(),
  );
  const wantsPeople = $derived(searching && wants("member"));
  const wantsCircles = $derived(searching && wants("circle"));
  const peopleIndex = $derived(createPeopleIndex(options.people()));
  const circleIndex = $derived(createCircleIndex(options.circles()));

  const postsQuery = useZeroQuery(
    () =>
      wantsPosts ? queries.posts.searchTitles({ search: term, limit: ZERO_POST_LIMIT }) : undefined,
    ZERO_TITLE_QUERY_OPTIONS,
  );
  const decisionsQuery = useZeroQuery(
    () =>
      wantsDecisions
        ? queries.decisions.searchTitles({ search: term, limit: ZERO_DECISION_LIMIT })
        : undefined,
    ZERO_TITLE_QUERY_OPTIONS,
  );
  const agentConversationsQuery = useZeroQuery(
    () =>
      wantsAgentConversations
        ? queries.ai.searchConversations({ search: term, limit: ZERO_AGENT_CONVERSATION_LIMIT })
        : undefined,
    ZERO_TITLE_QUERY_OPTIONS,
  );

  const results = $derived<SearchResult[]>([
    ...(wantsPosts ? (postsQuery.current ?? []).map(postResultOf) : []),
    ...(wantsDecisions
      ? (decisionsQuery.current ?? []).flatMap((decision) => {
          const post = decision.currentForPost;

          return post ? [decisionResultOf({ decision, teamId: post.teamId, team: post.team })] : [];
        })
      : []),
    ...(wantsAgentConversations
      ? (agentConversationsQuery.current ?? []).map(agentConversationResultOf)
      : []),
    ...(wantsPeople ? topMatches(peopleIndex, query).map(memberResultOf) : []),
    ...(wantsCircles ? topMatches(circleIndex, query).map(circleResultOf) : []),
  ]);
  const loading = $derived(
    postsQuery.loading || decisionsQuery.loading || agentConversationsQuery.loading,
  );

  return {
    get results() {
      return results;
    },
    get loading() {
      return loading;
    },
  };
};

export type ZeroInstantSource = ReturnType<typeof createZeroInstantSource>;
