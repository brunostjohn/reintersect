import type {
  CirclesIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsSearchDocument,
} from "@reintersect/backend/meilisearch";
import type {
  Mentionable,
  MentionSearchFn,
  MentionSuggestionItem,
} from "@reintersect/tiptap-svelte";
import type { Hit, MultiSearchQueryWithFederation } from "meilisearch";
import { Meilisearch } from "meilisearch";
import { localRuntime, MEILISEARCH_URL } from "$lib/constants";

interface MentionAuthContext {
  memberId: string;
  meilisearchToken: string | undefined;
  userId: string | undefined;
}

const INDEX_FOR_TYPE: Record<Mentionable, MeiliIndexName> = {
  person: "members",
  circle: "circles",
  post: "posts",
};

const ALL_TYPES: Mentionable[] = ["person", "circle", "post"];
const ACTIVE_MEMBERS_FILTER = "deactivated = false";
const MENTION_RANKING_SCORE_THRESHOLD = 0.2;
const MENTION_SEMANTIC_RATIO = 0.2;
const PERSON_FEDERATION_WEIGHT = 2;

const EMBEDDER_FOR_TYPE: Record<Mentionable, string> = {
  person: "members-openai",
  circle: "circles-openai",
  post: "posts-openai",
};

const SEARCHABLE_ATTRIBUTES_FOR_TYPE: Record<Mentionable, string[]> = {
  person: ["name", "firstName", "lastName", "subtitle"],
  circle: ["name", "slug"],
  post: ["titleWithoutMarkdown", "authorName", "betterTitle", "summaryWithoutMarkdown"],
};

const hasHydratedPostRelations = (hit: Hit): hit is Hit<PostsSearchDocument> =>
  typeof hit.author === "object" &&
  hit.author !== null &&
  typeof hit.circle === "object" &&
  hit.circle !== null;

const toMentionItem = (hit: Hit): MentionSuggestionItem | null => {
  const index = hit._federation?.indexUid as MeiliIndexName | undefined;

  if (index === "members") {
    const member = hit as Hit<MembersIndexDocument>;
    return {
      id: member.id,
      type: "person",
      text: member.name,
      imageUrl: member.avatar ?? null,
      subtitle: member.subtitle ?? null,
    };
  }

  if (index === "circles") {
    const circle = hit as Hit<CirclesIndexDocument>;
    return {
      id: circle.id,
      type: "circle",
      text: circle.name,
      imageUrl: circle.image ?? null,
      emoji: circle.emoji ?? null,
    };
  }

  if (index === "posts") {
    if (!hasHydratedPostRelations(hit)) return null;

    const post = hit;
    const author = post.author.name.trim();
    const subtitle = [author && `by ${author}`, post.circle.name].filter(Boolean).join(" · ");
    return {
      id: post.id,
      type: "post",
      text: post.titleWithoutMarkdown || "Untitled post",
      imageUrl: post.author.avatar ?? null,
      emoji: post.circle.emoji,
      contextLabel: post.circle.name,
      subtitle: subtitle || null,
    };
  }

  return null;
};

const matchPriority = (item: MentionSuggestionItem, query: string) => {
  const normalizedText = item.text.trim().toLocaleLowerCase();
  const normalizedQuery = query.trim().toLocaleLowerCase();

  if (normalizedText === normalizedQuery) return 0;
  if (normalizedText.startsWith(normalizedQuery)) return 1;
  return 2;
};

const prioritizeLiteralMatches = (items: MentionSuggestionItem[], query: string) =>
  [0, 1, 2].flatMap((priority) => items.filter((item) => matchPriority(item, query) === priority));

/**
 * Builds the `searchMentions` callback that the Tiptap mention popup consumes.
 * Reads the Meilisearch tenant token from the (reactive) auth context at call
 * time, so token refreshes are picked up automatically. Returns a flat,
 * result list across people / circles / posts, optionally narrowed by `options.types`
 * (used by the popup's Tab type-filter).
 */
export const createMentionSearch =
  (auth: MentionAuthContext): MentionSearchFn =>
  async (query, options) => {
    const trimmed = query.trim();
    const { meilisearchToken: token, userId } = auth;

    if (!(token && userId) || trimmed.length === 0) {
      return [];
    }

    const meili = new Meilisearch({ host: MEILISEARCH_URL, apiKey: token });
    const types = options?.types?.length ? options.types : ALL_TYPES;
    const queries = types.map((type) => ({
      indexUid: INDEX_FOR_TYPE[type],
      q: trimmed,
      attributesToSearchOn: SEARCHABLE_ATTRIBUTES_FOR_TYPE[type],
      rankingScoreThreshold: MENTION_RANKING_SCORE_THRESHOLD,
      ...(type === "person" && {
        federationOptions: { weight: PERSON_FEDERATION_WEIGHT },
        filter: ACTIVE_MEMBERS_FILTER,
      }),
      ...(!localRuntime && {
        hybrid: {
          embedder: EMBEDDER_FOR_TYPE[type],
          semanticRatio: MENTION_SEMANTIC_RATIO,
        },
      }),
    })) satisfies MultiSearchQueryWithFederation[];

    const { hits } = await meili.multiSearch(
      { federation: { limit: 20 }, queries },
      { headers: { "X-MS-USER-ID": userId }, signal: options?.signal },
    );

    return prioritizeLiteralMatches(
      hits
        .map(toMentionItem)
        .filter((item): item is MentionSuggestionItem => item !== null)
        .filter((item) => !(item.type === "person" && item.id === auth.memberId)),
      trimmed,
    );
  };
