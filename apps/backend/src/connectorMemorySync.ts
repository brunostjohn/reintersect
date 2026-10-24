import type {
  ConnectorMemoryJobEvent,
  ConnectorProvider,
  Linear,
} from "@reintersect/effect/schema";
import type { ConnectorResourceSignal, GranolaWebhookEvent } from "@reintersect/effect/services";
import {
  BackgroundJobs,
  CONNECTOR_RESOURCE_SIGNALS_JOB_OPTIONS,
  CONNECTOR_RESOURCE_SYNC_JOB_OPTIONS,
  connectorResourceSignalsDeduplication,
  connectorResourceSignalsThrottle,
  connectorResourceSyncDeduplication,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { connectorMemoryDeduplicationId, granolaNoteRef } from "@reintersect/effect/schema";
import {
  githubInstallationId,
  githubResourceSignals,
  linearResourceSignals,
  mapGithubConnectorEvent,
  mapLinearConnectorEvent,
  stampGranolaDelivery,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";
import { GithubInstallationOrganizations } from "#githubInstallationOrganizations";

interface ConnectorEnqueueOptions {
  readonly event: ConnectorMemoryJobEvent;
  readonly organizationId: string;
}

const enqueue = Effect.fn("connectorMemory.enqueue")(function* ({
  event,
  organizationId,
}: ConnectorEnqueueOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("extract-connector-memories", {
    payload: { organizationId, event },
    deduplication: { id: connectorMemoryDeduplicationId(event) },
  });
});

export interface ScheduleConnectorResourceSyncOptions {
  readonly externalRef: string;
  readonly organizationId: string;
  readonly reason: "webhook" | "viewer" | "placeholder";
}

export const scheduleConnectorResourceSync = Effect.fn("connectorMemory.scheduleResourceSync")(
  function* ({ externalRef, organizationId, reason }: ScheduleConnectorResourceSyncOptions) {
    const schedule = yield* BackgroundJobs;

    yield* schedule("sync-connector-resource", {
      payload: { organizationId, externalRef, reason },
      ...CONNECTOR_RESOURCE_SYNC_JOB_OPTIONS,
      deduplication: connectorResourceSyncDeduplication({ externalRef, organizationId }),
    });
  },
);

const ignoreScheduleFailure = (message: string) => (provider: string) =>
  Effect.catchAllCause((cause: unknown) => Effect.logWarning(message, { cause, provider }));

const ignoreEnqueueFailure = ignoreScheduleFailure(
  "Could not schedule connector memory extraction",
);
const ignoreSignalFailure = ignoreScheduleFailure(
  "Could not schedule the connector resource signals a webhook named",
);

const githubInstallationOrganization = Effect.fn("connectorMemory.githubOrganization")(function* (
  installationId: string,
) {
  const organizations = yield* GithubInstallationOrganizations;

  return yield* organizations.organizationOf(installationId);
});

const linearAccountOrganization = Effect.fn("connectorMemory.linearOrganization")(function* (
  accountExternalId: string,
) {
  const db = yield* PrismaService;

  return yield* db.workspaceIntegration
    .findFirst({
      where: { provider: "Linear", status: "Active", accountExternalId },
      select: { organizationId: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});

interface ConnectorSignalsEnqueueOptions {
  readonly organizationId: string;
  readonly provider: ConnectorProvider;
  readonly queueing: {
    readonly deduplication?: { readonly id: string; readonly ttl?: number };
    readonly delay?: number;
  };
  readonly signals: ReadonlyArray<ConnectorResourceSignal>;
}

const enqueueSignals = Effect.fn("connectorMemory.enqueueSignals")(function* ({
  organizationId,
  provider,
  queueing,
  signals,
}: ConnectorSignalsEnqueueOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("apply-connector-resource-signals", {
    payload: { organizationId, provider, signals },
    ...CONNECTOR_RESOURCE_SIGNALS_JOB_OPTIONS,
    ...queueing,
  });
});

const GITHUB_CHECK_EVENTS = ["check_run", "check_suite", "workflow_job", "workflow_run"];

interface GithubSignalsQueueingOptions {
  readonly deliveryId: string | null;
  readonly event: string;
  readonly organizationId: string;
  readonly signals: ReadonlyArray<ConnectorResourceSignal>;
}

const githubSignalsQueueing = ({
  deliveryId,
  event,
  organizationId,
  signals,
}: GithubSignalsQueueingOptions) => {
  if (Array.contains(GITHUB_CHECK_EVENTS, event)) {
    return connectorResourceSignalsThrottle({ organizationId, provider: "github", signals });
  }

  return Option.match(Option.fromNullable(deliveryId), {
    onNone: () => ({}),
    onSome: (id) => ({
      deduplication: connectorResourceSignalsDeduplication({ deliveryId: id, provider: "github" }),
    }),
  });
};

export interface GithubConnectorSignalOptions {
  readonly deliveryId: string | null;
  readonly event: string;
  readonly payload: unknown;
}

export const scheduleGithubConnectorSignals = Effect.fn("connectorSignals.github")(function* ({
  deliveryId,
  event,
  payload,
}: GithubConnectorSignalOptions) {
  const signals = githubResourceSignals({ event, payload });
  const installationId = githubInstallationId(payload);

  if (Array.isEmptyReadonlyArray(signals) || Option.isNone(installationId)) return;

  const integration = yield* githubInstallationOrganization(installationId.value);

  if (Option.isNone(integration)) return;

  const { organizationId } = integration.value;

  yield* enqueueSignals({
    organizationId,
    provider: "github",
    queueing: githubSignalsQueueing({ deliveryId, event, organizationId, signals }),
    signals,
  });
}, ignoreSignalFailure("github"));

export const scheduleLinearConnectorSignals = Effect.fn("connectorSignals.linear")(function* (
  payload: Linear.WebhookPayload,
) {
  const signals = linearResourceSignals(payload);

  if ("_tag" in payload || Array.isEmptyReadonlyArray(signals)) return;

  const integration = yield* linearAccountOrganization(payload.organizationId);

  if (Option.isNone(integration)) return;

  yield* enqueueSignals({
    organizationId: integration.value.organizationId,
    provider: "linear",
    queueing: {
      deduplication: connectorResourceSignalsDeduplication({
        deliveryId: `${payload.webhookId}:${payload.webhookTimestamp}`,
        provider: "linear",
      }),
    },
    signals,
  });
}, ignoreSignalFailure("linear"));

export interface GithubConnectorMemoryOptions {
  readonly event: string;
  readonly payload: unknown;
}

export const scheduleGithubConnectorMemory = Effect.fn("connectorMemory.github")(function* ({
  event,
  payload,
}: GithubConnectorMemoryOptions) {
  const mapped = mapGithubConnectorEvent({ event, payload });
  const installationId = githubInstallationId(payload);

  if (Option.isNone(mapped) || Option.isNone(installationId)) {
    return yield* Effect.logInfo("Ignored a GitHub webhook the connector pipeline does not read", {
      event,
    });
  }

  const integration = yield* githubInstallationOrganization(installationId.value);

  if (Option.isNone(integration)) return;

  yield* enqueue({ event: mapped.value, organizationId: integration.value.organizationId });
}, ignoreEnqueueFailure("github"));

export const scheduleLinearConnectorMemory = Effect.fn("connectorMemory.linear")(function* (
  payload: Linear.WebhookPayload,
) {
  const mapped = mapLinearConnectorEvent(payload);

  if ("_tag" in payload || Option.isNone(mapped)) {
    return yield* Effect.logInfo("Ignored a Linear webhook the connector pipeline does not read", {
      action: payload.action,
      type: payload.type,
    });
  }

  const integration = yield* linearAccountOrganization(payload.organizationId);

  if (Option.isNone(integration)) return;

  yield* enqueue({ event: mapped.value, organizationId: integration.value.organizationId });
}, ignoreEnqueueFailure("linear"));

export interface GranolaConnectorMemoryOptions {
  readonly event: GranolaWebhookEvent;
  readonly integrationId: string;
  readonly organizationId: string;
}

export const scheduleGranolaConnectorMemory = Effect.fn("connectorMemory.granola")(function* ({
  event,
  integrationId,
  organizationId,
}: GranolaConnectorMemoryOptions) {
  const deliveredAt = new Date(yield* Clock.currentTimeMillis);

  yield* enqueue({
    event: {
      _tag: "granolaNotePointer",
      externalRef: granolaNoteRef(event.note_id),
      eventId: event.event_id,
      noteId: event.note_id,
      eventType: event.event_type,
    },
    organizationId,
  });

  yield* stampGranolaDelivery({ integrationId, at: deliveredAt });
}, ignoreEnqueueFailure("granola"));
