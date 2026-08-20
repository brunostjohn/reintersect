export const connectionsQueryKey = (memberId: string) => ["connections", "list", memberId];

export const connectionCatalogQueryKey = (memberId: string, search: string) => [
  "connections",
  "catalog",
  memberId,
  search,
];

export const connectionPollQueryKey = (memberId: string, connectedAccountId: string) => [
  "connections",
  "poll",
  memberId,
  connectedAccountId,
];

export const toolkitQueryKey = (slug: string) => ["connections", "toolkit", slug];

export const toolMetaQueryKey = (slug: string) => ["composio", "tool", slug];

export const CONNECTION_POLL_INTERVAL_MS = 2000;
export const CONNECTION_POLL_TIMEOUT_MS = 120_000;
