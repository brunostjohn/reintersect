import type { QueryClient } from "@tanstack/react-query";
import type { PrefetchJob, Zero } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import {
  agentListFilterCountQueries,
  agentListFirstPageQuery,
} from "@/components/agents/agentListQueries";
import {
  RECENT_SEARCHES_LIMIT,
  recentActivityQuery,
  suggestionSince,
} from "@/components/agents/starters/useSuggestionSignals";
import { agentModelsQuery } from "@/lib/agents/model";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { PrefetchJobSet } from "@/lib/prefetch/jobSet";
import { prefetchScheduler } from "@/lib/prefetch/scheduler";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export const AGENT_RECENT_TRANSCRIPTS = 3;

export const agentsListJob = () =>
  ({
    key: "agents:list",
    priority: "likely",
    run: (zero: Zero) => {
      const options = { ttl: PREFETCH_TTL.likely };
      const recent = zero.materialize(
        queries.ai.conversations({ dir: "backward", limit: AGENT_RECENT_TRANSCRIPTS }),
        options,
      );
      const transcripts = new PrefetchJobSet(prefetchScheduler);
      const unsubscribe = recent.addListener((rows) =>
        transcripts.sync(
          zero,
          Array.map(rows, ({ id }) =>
            agentConversationPrefetchJob({ conversationId: id }, "background"),
          ),
        ),
      );

      return [
        zero.preload(agentListFirstPageQuery(), options),
        zero.preload(queries.favourites.mine(), options),
        {
          cleanup: () => {
            unsubscribe();
            recent.destroy();
            transcripts.releaseAll();
          },
        },
      ];
    },
  }) satisfies PrefetchJob;

export const agentFilterCountsJob = () =>
  ({
    key: "agents:filter-counts",
    priority: "background",
    run: (zero: Zero) => {
      const options = { ttl: PREFETCH_TTL.background };

      return Array.map(agentListFilterCountQueries(), (query) => zero.preload(query, options));
    },
  }) satisfies PrefetchJob;

interface AgentSuggestionsJobOptions {
  readonly queryClient: QueryClient;
  readonly memberId: string;
}

export const agentSuggestionsJob = ({ queryClient, memberId }: AgentSuggestionsJobOptions) =>
  ({
    key: `agents:suggestions:${memberId}`,
    priority: "likely",
    run: (zero: Zero) => {
      const options = { ttl: PREFETCH_TTL.likely };

      return [
        zero.preload(
          queries.ai.unfinishedConversations({ since: suggestionSince(Date.now()) }),
          options,
        ),
        zero.preload(queries.posts.myUnreadActivity(), options),
        zero.preload(queries.posts.myActionOwnerDecisions(), options),
        zero.preload(queries.searches({ limit: RECENT_SEARCHES_LIMIT }), options),
        zero.preload(queries.circles.myCircles(), options),
        zero.preload(queries.integrations.workspaceIntegrations({}), options),
        {
          cleanup: () => undefined,
          complete: queryClient.prefetchQuery(recentActivityQuery(memberId)),
        },
      ];
    },
  }) satisfies PrefetchJob;

export const agentModelsJob = (queryClient: QueryClient) =>
  ({
    key: "agents:models",
    priority: "likely",
    run: () => [
      { cleanup: () => undefined, complete: queryClient.prefetchQuery(agentModelsQuery) },
    ],
  }) satisfies PrefetchJob;
