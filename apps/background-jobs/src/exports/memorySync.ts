export const MEMORY_POST_EXTRACTION_DELAY_MS = 300_000;

const DEDUPLICATION_HEADROOM_MS = 5000;

export const MEMORY_POST_EXTRACTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  delay: MEMORY_POST_EXTRACTION_DELAY_MS,
} as const;

export const memoryPostDeduplication = (
  postId: string,
  delayMs: number = MEMORY_POST_EXTRACTION_DELAY_MS,
) => ({
  id: `memory-post:${postId}`,
  ttl: Math.max(delayMs - DEDUPLICATION_HEADROOM_MS, 1),
  extend: true,
  replace: true,
});

export const memoryEditDeduplication = (conversationId: string, userMessageId: string) => ({
  id: `memory-edit:${conversationId}:${userMessageId}`,
});

export const connectorResourceResolveKey = (organizationId: string) =>
  `resolve-connector-resources:${organizationId}`;

export const CONNECTOR_RESOURCE_SYNC_DELAY_MS = 5000;

export const CONNECTOR_RESOURCE_SYNC_FLOOR_MS = 30_000;

export interface ConnectorResourceSyncKeyOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const connectorResourceSyncKey = ({
  externalRef,
  organizationId,
}: ConnectorResourceSyncKeyOptions) => `sync-connector-resource:${organizationId}:${externalRef}`;

export const connectorResourceSyncDeduplication = (options: ConnectorResourceSyncKeyOptions) => ({
  id: connectorResourceSyncKey(options),
});

export const CONNECTOR_RESOURCE_SYNC_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  delay: CONNECTOR_RESOURCE_SYNC_DELAY_MS,
} as const;

export const WRITE_BACK_POST_LINK_DELAY_MS = 2000;

export const writeBackPostLinkDeduplication = (externalRef: string) => ({
  id: `write-back-post-link:${externalRef}`,
  ttl: WRITE_BACK_POST_LINK_DELAY_MS,
  extend: true,
  replace: true,
});

export const CONNECTOR_RESOURCE_SIGNALS_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export interface ConnectorResourceSignalsKeyOptions {
  readonly deliveryId: string;
  readonly provider: string;
}

export const connectorResourceSignalsKey = ({
  deliveryId,
  provider,
}: ConnectorResourceSignalsKeyOptions) =>
  `apply-connector-resource-signals:${provider}:${deliveryId}`;

export const connectorResourceSignalsDeduplication = (
  options: ConnectorResourceSignalsKeyOptions,
) => ({ id: connectorResourceSignalsKey(options) });
