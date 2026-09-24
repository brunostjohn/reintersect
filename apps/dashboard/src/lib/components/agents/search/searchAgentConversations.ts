import type { AgentConversationsIndexDocument } from "@reintersect/backend/meilisearch";
import type { Hit, MultiSearchQuery } from "meilisearch";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Meilisearch } from "meilisearch";
import { localRuntime, MEILISEARCH_URL } from "$lib/constants";

export const AGENT_CONVERSATION_SEARCH_LIMIT = 30;
const AGENT_CONVERSATION_SEMANTIC_RATIO = 0.4;
const AGENT_CONVERSATION_RANKING_SCORE_THRESHOLD = 0.1;

const agentConversationsSearchQuery = (searchTerm: string) =>
  ({
    indexUid: "agentConversations",
    q: searchTerm,
    rankingScoreThreshold: AGENT_CONVERSATION_RANKING_SCORE_THRESHOLD,
    ...(localRuntime
      ? {}
      : {
          hybrid: {
            embedder: EMBEDDER_NAME_BY_INDEX.agentConversations,
            semanticRatio: AGENT_CONVERSATION_SEMANTIC_RATIO,
          },
        }),
  }) satisfies MultiSearchQuery;

interface SearchAgentConversationsOptions {
  readonly signal?: AbortSignal;
  readonly token: string;
  readonly userId: string;
}

export const searchAgentConversationIds = async (
  searchTerm: string,
  { signal, token, userId }: SearchAgentConversationsOptions,
) => {
  const meili = new Meilisearch({ host: MEILISEARCH_URL, apiKey: token });

  const { results } = await meili.multiSearch<
    { queries: MultiSearchQuery[] },
    AgentConversationsIndexDocument
  >(
    {
      queries: [
        { ...agentConversationsSearchQuery(searchTerm), limit: AGENT_CONVERSATION_SEARCH_LIMIT },
      ],
    },
    { headers: { "X-MS-USER-ID": userId }, signal },
  );

  return (results.at(0)?.hits ?? []).map(({ id }: Hit<AgentConversationsIndexDocument>) => id);
};
