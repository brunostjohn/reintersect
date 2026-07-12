import type {
  CirclesIndexDocument,
  MeiliIndexName,
  MembersIndexDocument,
  PostsIndexDocument,
} from "@reintersect/backend/meilisearch";
import type {
  Mentionable,
  MentionSearchFn,
  MentionSuggestionItem,
} from "@reintersect/tiptap/svelte";
import type { Hit, MultiSearchQueryWithFederation } from "meilisearch";
import { Meilisearch } from "meilisearch";
import { MEILISEARCH_URL } from "$lib/constants";

interface MentionAuthContext {
  memberId: string;
  meilisearchToken: string | undefined;
}

const INDEX_FOR_TYPE: Record<Mentionable, MeiliIndexName> = {
  person: "members",
  circle: "circles",
  post: "posts",
};

const ALL_TYPES: Mentionable[] = ["person", "circle", "post"];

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
    const post = hit as Hit<PostsIndexDocument>;
    const author = [post.authorFirstName, post.authorLastName].filter(Boolean).join(" ").trim();
    const subtitle = [author && `by ${author}`, post.teamName].filter(Boolean).join(" · ");
    return {
      id: post.id,
      type: "post",
      text: post.titleWithoutMarkdown || "Untitled post",
      imageUrl: post.authorAvatar ?? null,
      emoji: post.teamEmoji,
      contextLabel: post.teamName,
      subtitle: subtitle || null,
    };
  }

  return null;
};

/**
 * Builds the `searchMentions` callback that the Tiptap mention popup consumes.
 * Reads the Meilisearch tenant token from the (reactive) auth context at call
 * time, so token refreshes are picked up automatically. Returns a flat,
 * federation-ranked list across people / circles / posts, optionally narrowed by
 * `options.types` (used by the popup's Tab type-filter).
 */
export const createMentionSearch =
  (auth: MentionAuthContext): MentionSearchFn =>
  async (query, options) => {
    const trimmed = query.trim();
    const token = auth.meilisearchToken;

    if (!token || trimmed.length === 0) {
      return [];
    }

    const meili = new Meilisearch({ host: MEILISEARCH_URL, apiKey: token });
    const types = options?.types?.length ? options.types : ALL_TYPES;
    const queries = types.map(
      (type) =>
        ({ indexUid: INDEX_FOR_TYPE[type], q: trimmed }) satisfies MultiSearchQueryWithFederation,
    );

    const { hits } = await meili.multiSearch(
      { federation: { limit: 20 }, queries },
      { signal: options?.signal },
    );

    return hits
      .map(toMentionItem)
      .filter((item): item is MentionSuggestionItem => item !== null)
      .filter((item) => !(item.type === "person" && item.id === auth.memberId));
  };
