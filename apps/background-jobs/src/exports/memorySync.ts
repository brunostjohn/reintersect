import type { Prisma } from "@reintersect/database";
import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { ConnectorResourceSignal } from "@reintersect/effect/services";
import { createHash } from "node:crypto";
import { Duration, Match } from "effect";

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

export const connectorResourceSyncFloorMs = (provider: ConnectorResourceProviderValue) =>
  Match.value(provider).pipe(
    Match.when("Web", () => Duration.toMillis(Duration.days(7))),
    Match.when("Reintersect", () => Number.POSITIVE_INFINITY),
    Match.orElse(() => CONNECTOR_RESOURCE_SYNC_FLOOR_MS),
  );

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

export const CONNECTOR_RESOURCE_SIGNALS_THROTTLE_DELAY_MS = 10_000;

export interface ConnectorResourceSignalsThrottleOptions {
  readonly organizationId: string;
  readonly provider: string;
  readonly signals: ReadonlyArray<ConnectorResourceSignal>;
}

export const connectorResourceSignalsThrottle = ({
  organizationId,
  provider,
  signals,
}: ConnectorResourceSignalsThrottleOptions) => ({
  delay: CONNECTOR_RESOURCE_SIGNALS_THROTTLE_DELAY_MS,
  deduplication: {
    id: `apply-connector-resource-signals:${provider}:${organizationId}:${createHash("sha256").update(JSON.stringify(signals)).digest("hex")}`,
    ttl: Math.max(CONNECTOR_RESOURCE_SIGNALS_THROTTLE_DELAY_MS - DEDUPLICATION_HEADROOM_MS, 1),
  },
});

export const REFERENCE_CONTEXT_POST_HOST_KEY = "post";

const REFERENCE_CONTEXT_COMMENT_HOST_PREFIX = "comment";

export const referenceContextHostKey = (commentId: string | null) =>
  commentId ?? REFERENCE_CONTEXT_POST_HOST_KEY;

export const SHAREABLE_REFERENCE_CONTEXT_WHERE = {
  status: "ready",
  line: { not: null },
  crossable: true,
} satisfies Prisma.ReferenceContextWhereInput;

export const REFERENCE_CONTEXT_DELAY_MS = 10_000;

const REFERENCE_CONTEXT_DEDUPLICATION_TTL_MS = 30_000;

export const REFERENCE_CONTEXT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export interface ReferenceContextKeyOptions {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly postId: string | null;
}

const referenceContextHostId = ({ commentId, postId }: ReferenceContextKeyOptions) =>
  commentId === null
    ? `${postId}:${REFERENCE_CONTEXT_POST_HOST_KEY}`
    : `${REFERENCE_CONTEXT_COMMENT_HOST_PREFIX}:${commentId}`;

export const referenceContextDeduplication = (options: ReferenceContextKeyOptions) => ({
  id: `reference-context:${referenceContextHostId(options)}:${options.externalRef}`,
  ttl: REFERENCE_CONTEXT_DEDUPLICATION_TTL_MS,
  extend: true,
  replace: true,
});

export const REFERENCE_CONTEXTS_REFRESH_DELAY_MS = 30_000;

const REFERENCE_CONTEXTS_REFRESH_DEDUPLICATION_TTL_MS = 60_000;

export const REFERENCE_CONTEXTS_REFRESH_JOB_OPTIONS = {
  ...REFERENCE_CONTEXT_JOB_OPTIONS,
  delay: REFERENCE_CONTEXTS_REFRESH_DELAY_MS,
} as const;

export interface ReferenceContextsRefreshKeyOptions {
  readonly externalRef: string;
  readonly organizationId: string;
}

export const referenceContextsRefreshDeduplication = ({
  externalRef,
  organizationId,
}: ReferenceContextsRefreshKeyOptions) => ({
  id: `reference-contexts-refresh:${organizationId}:${externalRef}`,
  ttl: REFERENCE_CONTEXTS_REFRESH_DEDUPLICATION_TTL_MS,
  extend: true,
  replace: true,
});
