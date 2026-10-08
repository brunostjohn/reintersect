import type { MeiliIndexName } from "@reintersect/backend/meilisearch";
import type { MentionSuggestionItem, SearchableMentionable } from "@reintersect/tiptap/isomorphic";
import type { SearchHit } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { dev } from "@/lib/constants";
import { federatedSearch } from "@/lib/meilisearch/multiSearch";
import { isHitOf } from "@/lib/meilisearch/types";

const MENTION_LIMIT = 12;
const MENTION_RANKING_SCORE_THRESHOLD = 0.2;
const MENTION_SEMANTIC_RATIO = 0.2;
const ACTIVE_MEMBERS_FILTER = "deactivated = false";

const INDEX_FOR_TYPE: Record<SearchableMentionable, MeiliIndexName> = {
  person: "members",
  circle: "circles",
  post: "posts",
  agentConversation: "agentConversations",
};

const EMBEDDER_FOR_TYPE: Record<SearchableMentionable, string> = {
  person: "members-text",
  circle: "circles-text",
  post: "posts-text",
  agentConversation: "agentConversations-text",
};

const SEARCHABLE_ATTRIBUTES_FOR_TYPE: Record<SearchableMentionable, string[]> = {
  person: ["name", "firstName", "lastName", "subtitle"],
  circle: ["name", "slug"],
  post: ["titleWithoutMarkdown", "authorName", "betterTitle", "summaryWithoutMarkdown"],
  agentConversation: ["title", "summary"],
};

const toMentionItem = (hit: SearchHit): MentionSuggestionItem | null => {
  if (isHitOf(hit, "members")) {
    return {
      id: hit.id,
      imageUrl: hit.avatar ?? null,
      subtitle: hit.subtitle ?? null,
      text: hit.name,
      type: "person",
    };
  }

  if (isHitOf(hit, "circles")) {
    return {
      emoji: hit.emoji ?? null,
      id: hit.id,
      imageUrl: hit.image ?? null,
      text: hit.name,
      type: "circle",
    };
  }

  if (isHitOf(hit, "posts")) {
    const author = hit.author?.name.trim() ?? "";
    const subtitle = [
      author && m.sidebar_chrome_mention_post_by_author({ author }),
      hit.circle.name,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      contextLabel: hit.circle.name,
      emoji: hit.circle.emoji,
      id: hit.id,
      imageUrl: hit.author?.avatar ?? null,
      subtitle: subtitle || null,
      text: hit.titleWithoutMarkdown || m.common_labels_untitled_post(),
      type: "post",
    };
  }

  if (isHitOf(hit, "agentConversations")) {
    return {
      contextLabel: m.common_counts_messages({ count: hit.messageCount }),
      id: hit.id,
      imageUrl: null,
      subtitle: hit.summary || null,
      text: hit.title,
      type: "agentConversation",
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

export interface SearchMentionsOptions {
  token: string;
  query: string;
  type?: SearchableMentionable | null;
  excludeMemberId?: string;
  signal?: AbortSignal;
}

export const searchMentions = async ({
  token,
  query,
  type,
  excludeMemberId,
  signal,
}: SearchMentionsOptions): Promise<MentionSuggestionItem[]> => {
  const trimmed = query.trim();
  const unfiltered: SearchableMentionable[] =
    trimmed.length === 0 ? ["person"] : ["person", "circle", "post"];
  const types: SearchableMentionable[] = type ? [type] : unfiltered;

  const queries = types.map((kind) => ({
    attributesToSearchOn: SEARCHABLE_ATTRIBUTES_FOR_TYPE[kind],
    indexUid: INDEX_FOR_TYPE[kind],
    q: trimmed,
    ...(trimmed.length > 0 && { rankingScoreThreshold: MENTION_RANKING_SCORE_THRESHOLD }),
    ...(kind === "person" && { filter: ACTIVE_MEMBERS_FILTER }),
    ...(!dev &&
      trimmed.length > 0 && {
        hybrid: { embedder: EMBEDDER_FOR_TYPE[kind], semanticRatio: MENTION_SEMANTIC_RATIO },
      }),
  }));

  const hits = await federatedSearch({ limit: MENTION_LIMIT, queries, signal, token });

  return prioritizeLiteralMatches(
    hits
      .map(toMentionItem)
      .filter(
        (item): item is MentionSuggestionItem =>
          item !== null && !(item.type === "person" && item.id === excludeMemberId),
      ),
    trimmed,
  );
};
