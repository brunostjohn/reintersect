import type {
  AgentConversationsIndexDocument,
  CirclesIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsSearchDocument,
} from "@reintersect/backend/meilisearch";
import type { SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type {
  Mentionable,
  MentionImageResolver,
  MentionSearchFn,
  MentionSuggestionItem,
} from "@reintersect/tiptap-svelte";
import type { Hit } from "meilisearch";
import type { FrecencyAdapter } from "$lib/search/frecency.svelte";
import type { CircleMembershipRow, PersonRow } from "$lib/search/zeroInstant.svelte";
import { m } from "@reintersect/copy/messages";
import { conversationHasByline } from "@reintersect/effect/clientUtils";
import { Array, Option } from "effect";
import { conversationHitTitle } from "$lib/search/conversationHit";
import { compareMatches, createMatchIndex } from "$lib/search/fuzzyMatch";
import { getMeilisearchClient } from "$lib/search/meiliClient";
import { buildMentionQueries, MENTION_FEDERATION_LIMIT } from "$lib/search/meiliQueries";
import { resultKey } from "$lib/search/types";
import { getDefaultMentionItems } from "./defaultMentionItems";
import { matchPriority, PERSON_FRECENCY_BOOST, relevanceTier } from "./mentionRanking";

interface MentionAuthContext {
  memberId: string;
  meilisearchToken: string | undefined;
  userId: string | undefined;
}

export interface MentionSearchOptions {
  auth: MentionAuthContext;
  people: () => readonly PersonRow[];
  circles: () => readonly CircleMembershipRow[];
  frecency: Pick<FrecencyAdapter, "scoreFor">;
  imageResolver: MentionImageResolver;
  agentConversationsEnabled: () => boolean;
}

interface SearchableMentionItem extends MentionSuggestionItem {
  type: SearchableMentionable;
}

const MENTION_LOCAL_RESULT_LIMIT = 40;

const ALL_TYPES: SearchableMentionable[] = ["person", "circle", "post"];
const ALL_TYPES_WITH_AGENT_CONVERSATIONS: SearchableMentionable[] = [
  ...ALL_TYPES,
  "agentConversation",
];

const isSearchableMentionItem = (item: MentionSuggestionItem): item is SearchableMentionItem =>
  item.type !== "reintersect";

const allowedTypes = (
  options: MentionSearchOptions,
  requested: readonly Mentionable[] | undefined,
): SearchableMentionable[] => {
  const allowed = options.agentConversationsEnabled()
    ? ALL_TYPES_WITH_AGENT_CONVERSATIONS
    : ALL_TYPES;

  return requested?.length
    ? requested.filter((type): type is SearchableMentionable =>
        allowed.some((candidate) => candidate === type),
      )
    : allowed;
};

interface PostMentionHit extends Omit<PostsSearchDocument, "author"> {
  author?: PostsSearchDocument["author"];
  authorName?: string;
}

const hasHydratedPostRelations = (hit: Hit): hit is Hit<PostMentionHit> =>
  typeof hit.circle === "object" && hit.circle !== null;

const postSubtitle = (post: Hit<PostMentionHit>) => {
  const author = conversationHasByline(post.authorKind)
    ? (post.author?.name ?? post.authorName ?? "").trim()
    : "";

  return [author && m.sidebar_chrome_mention_post_by_author({ author }), post.circle.name]
    .filter(Boolean)
    .join(" · ");
};

const toMentionItem = (hit: Hit): Option.Option<SearchableMentionItem> => {
  const index = hit._federation?.indexUid as MeiliIndexName | undefined;

  if (index === "members") {
    const member = hit as Hit<MembersIndexDocument>;
    return Option.some({
      id: member.id,
      type: "person",
      text: member.name,
      imageUrl: member.avatar ?? null,
      subtitle: member.subtitle ?? null,
    });
  }

  if (index === "circles") {
    const circle = hit as Hit<CirclesIndexDocument>;
    return Option.some({
      id: circle.id,
      type: "circle",
      text: circle.name,
      imageUrl: circle.image ?? null,
      emoji: circle.emoji ?? null,
    });
  }

  if (index === "agentConversations") {
    const conversation = hit as Hit<AgentConversationsIndexDocument>;
    return Option.some({
      id: conversation.id,
      type: "agentConversation",
      text: conversation.title,
      imageUrl: null,
      contextLabel: m.common_counts_messages({ count: conversation.messageCount }),
      subtitle: conversation.summary || null,
    });
  }

  if (index === "posts") {
    if (!hasHydratedPostRelations(hit)) return Option.none();

    const post = hit;
    const subtitle = postSubtitle(post);
    return Option.some({
      id: post.id,
      type: "post",
      text: conversationHitTitle(post),
      imageUrl: post.author?.avatar ?? null,
      emoji: post.circle.emoji,
      contextLabel: post.circle.name,
      subtitle: subtitle || null,
    });
  }

  return Option.none();
};

const frecencyKeyOf = (item: SearchableMentionItem) =>
  resultKey(item.type === "person" ? "member" : item.type, item.id);

interface RankMentionsOptions {
  items: SearchableMentionItem[];
  query: string;
  frecency: Pick<FrecencyAdapter, "scoreFor">;
}

const rankMentions = ({ items, query, frecency }: RankMentionsOptions) =>
  items
    .map((item) => ({
      item,
      tier: relevanceTier(item, query),
      priority: matchPriority(item, query),
      score:
        frecency.scoreFor(frecencyKeyOf(item), query) +
        (item.type === "person" ? PERSON_FRECENCY_BOOST : 0),
    }))
    .toSorted((a, b) => a.tier - b.tier || b.score - a.score || a.priority - b.priority)
    .map(({ item }) => item);

interface SearchIndexesOptions {
  query: string;
  signal: AbortSignal | undefined;
  token: string;
  types: SearchableMentionable[];
  userId: string;
}

const searchIndexes = async ({ query, signal, token, types, userId }: SearchIndexesOptions) => {
  const { hits } = await getMeilisearchClient(token).multiSearch(
    {
      federation: { limit: MENTION_FEDERATION_LIMIT },
      queries: buildMentionQueries({ query, types }),
    },
    { headers: { "X-MS-USER-ID": userId }, signal },
  );

  return hits;
};

interface LocalMentionsOptions {
  query: string;
  types: readonly SearchableMentionable[];
  options: MentionSearchOptions;
}

const localMentions = ({ query, types, options }: LocalMentionsOptions) => {
  const candidates = getDefaultMentionItems({
    people: types.includes("person") ? options.people() : [],
    circles: types.includes("circle") ? options.circles() : [],
    imageResolver: options.imageResolver,
  })
    .filter(isSearchableMentionItem)
    .filter((item) => !(item.type === "person" && item.id === options.auth.memberId));

  const matches = createMatchIndex(candidates, (item) => ({
    title: item.text,
    aliases: item.contextLabel ? [item.contextLabel] : [],
  }))
    .search(query)
    .toSorted(compareMatches)
    .map(({ item }) => item);

  return rankMentions({ items: matches, query, frecency: options.frecency }).slice(
    0,
    MENTION_LOCAL_RESULT_LIMIT,
  );
};

export const createMentionInstant =
  (options: MentionSearchOptions) =>
  (query: string, instantOptions?: { types?: Mentionable[] }): MentionSuggestionItem[] => {
    const trimmed = query.trim();

    if (trimmed.length === 0) return [];

    const types = allowedTypes(options, instantOptions?.types);

    if (types.length === 0) return [];

    return localMentions({ query: trimmed, types, options });
  };

export const createMentionSearch =
  (options: MentionSearchOptions): MentionSearchFn =>
  async (query, searchOptions) => {
    const trimmed = query.trim();
    const { auth, frecency } = options;

    if (trimmed.length === 0) return [];

    const types = allowedTypes(options, searchOptions?.types);

    if (types.length === 0) return [];

    const local = localMentions({ query: trimmed, types, options });
    const { meilisearchToken: token, userId } = auth;
    const hits =
      token && userId
        ? await searchIndexes({
            query: trimmed,
            signal: searchOptions?.signal,
            token,
            types,
            userId,
          })
        : [];
    const remote = Array.filterMap(hits, toMentionItem).filter(
      (item) => !(item.type === "person" && item.id === auth.memberId),
    );
    const remoteByKey = new Map(remote.map((item) => [frecencyKeyOf(item), item]));
    const localKeys = new Set(local.map(frecencyKeyOf));
    const items = [
      ...local.map((item) => {
        const hit = remoteByKey.get(frecencyKeyOf(item));

        return hit && item.imageUrl === null ? { ...item, imageUrl: hit.imageUrl } : item;
      }),
      ...remote.filter((item) => !localKeys.has(frecencyKeyOf(item))),
    ];

    return rankMentions({ items, query: trimmed, frecency });
  };
