import type { AgentConversationFilter } from "@reintersect/zero";
import {
  AGENT_CONVERSATIONS_PAGE_SIZE,
  getAgentConversationsFilterCountQuery,
  getAgentConversationsPageQuery,
} from "@reintersect/zero";

export type CountedAgentFilter = Exclude<AgentConversationFilter, "archived">;

export const COUNTED_AGENT_FILTERS: ReadonlyArray<CountedAgentFilter> = [
  "running",
  "failed",
  "sharedWithMe",
  "sharedByMe",
];

export interface AgentListPageOptions {
  readonly filter: AgentConversationFilter | null;
  readonly limit: number;
}

export const agentListPageQuery = ({ filter, limit }: AgentListPageOptions) =>
  getAgentConversationsPageQuery({
    dir: "backward",
    limit,
    start: null,
    filter: filter ?? undefined,
  });

export const agentListFirstPageQuery = () =>
  agentListPageQuery({ filter: null, limit: AGENT_CONVERSATIONS_PAGE_SIZE });

export const agentListFilterCountQueries = () =>
  COUNTED_AGENT_FILTERS.map((filter) => getAgentConversationsFilterCountQuery(filter));
