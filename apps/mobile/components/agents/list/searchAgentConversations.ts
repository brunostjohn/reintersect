import type { MultiSearchQuery } from "meilisearch";
import { Meilisearch } from "meilisearch";
import { dev, MEILISEARCH_URL } from "@/lib/constants";

const AGENT_CONVERSATION_SEARCH_LIMIT = 30;
const AGENT_CONVERSATION_SEMANTIC_RATIO = 0.4;
const AGENT_CONVERSATION_RANKING_SCORE_THRESHOLD = 0.1;
const AGENT_CONVERSATIONS_EMBEDDER = "agentConversations-text";

interface AgentConversationHit {
  readonly id: string;
}

interface SearchAgentConversationsOptions {
  readonly term: string;
  readonly token: string;
  readonly signal?: AbortSignal;
}

export const searchAgentConversationIds = async ({
  term,
  token,
  signal,
}: SearchAgentConversationsOptions) => {
  const meili = new Meilisearch({ host: MEILISEARCH_URL, apiKey: token });
  const query = {
    indexUid: "agentConversations",
    q: term,
    limit: AGENT_CONVERSATION_SEARCH_LIMIT,
    rankingScoreThreshold: AGENT_CONVERSATION_RANKING_SCORE_THRESHOLD,
    attributesToRetrieve: ["id"],
    ...(dev
      ? {}
      : {
          hybrid: {
            embedder: AGENT_CONVERSATIONS_EMBEDDER,
            semanticRatio: AGENT_CONVERSATION_SEMANTIC_RATIO,
          },
        }),
  } satisfies MultiSearchQuery;
  const { results } = await meili.multiSearch<
    { queries: MultiSearchQuery[] },
    AgentConversationHit
  >({ queries: [query] }, { signal });

  return (results[0]?.hits ?? []).map(({ id }) => id);
};
