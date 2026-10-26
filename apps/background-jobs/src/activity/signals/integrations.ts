import type {
  IntegrationReconnectSignalSchema,
  ModelAccountLapsedSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { modelAccountRequestIdentity } from "#activity/modelAccounts";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { contextOfFacts } from "./conversation";

type IntegrationReconnectSignal = typeof IntegrationReconnectSignalSchema.Type;

type ModelAccountLapsedSignal = typeof ModelAccountLapsedSignalSchema.Type;

interface ReconnectPayload {
  readonly integrationId: string;
  readonly failedAt: number;
}

export const integrationReconnectSignals = Effect.fn("activity.signals.integrationReconnect")(
  function* ({ payload, memberIds }: ActivitySignalBuilderInput<ReconnectPayload>) {
    const db = yield* PrismaService;

    const integration = yield* db.workspaceIntegration.findUnique({
      where: { id: payload.integrationId },
      select: { organizationId: true, provider: true },
    });

    if (integration === null) return [];

    const identity = `integration:${payload.integrationId}:${payload.failedAt}`;

    return [
      {
        kind: "workspace-integration-needs-reconnect",
        organizationId: integration.organizationId,
        context: contextOfFacts({
          ...EMPTY_ACTIVITY_FACTS,
          title: Option.some(integrationProviderLabel(integration.provider)),
          titleByMachine: false,
        }),
        subject: { kind: "integration", id: payload.integrationId },
        occurrenceKey: `integration:${payload.integrationId}:failed:${payload.failedAt}`,
        actorId: null,
        occurredAt: payload.failedAt,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "integrationLost" as const,
          tier: "needsYou" as const,
          verb: "reconnect" as const,
          target: null,
          readAt: null,
          repliedAt: null,
          request: { identity, mode: "exact" as const },
        })),
      } satisfies IntegrationReconnectSignal,
    ];
  },
);

interface ModelAccountLapsePayload {
  readonly organizationId: string;
  readonly authId: string;
  readonly lapsedOn: string;
}

export const modelAccountLapsedSignals = Effect.fn("activity.signals.modelAccountLapsed")(
  function* ({ payload, memberIds }: ActivitySignalBuilderInput<ModelAccountLapsePayload>) {
    const db = yield* PrismaService;

    const auth = yield* db.thirdPartyModelAuth.findUnique({
      where: { id: payload.authId },
      select: { organizationId: true, provider: true, refreshFailedAt: true },
    });

    if (auth === null) return [];

    const occurredAt = auth.refreshFailedAt?.getTime() ?? (yield* Clock.currentTimeMillis);
    const ownerKind = auth.organizationId === payload.organizationId ? "workspace" : "shared";
    const identity = modelAccountRequestIdentity(payload);

    return [
      {
        kind: "workspace-model-account-lapsed",
        organizationId: payload.organizationId,
        context: contextOfFacts({
          ...EMPTY_ACTIVITY_FACTS,
          title: Option.some(m.activity_model_account_title({ provider: auth.provider })),
          titleByMachine: false,
        }),
        subject: { kind: "modelAccount", id: payload.authId },
        occurrenceKey: identity,
        actorId: null,
        occurredAt,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "modelAccountLapsed" as const,
          tier: "needsYou" as const,
          verb: "reconnect" as const,
          target: ownerKind,
          readAt: null,
          repliedAt: null,
          request: { identity, mode: "exact" as const },
        })),
      } satisfies ModelAccountLapsedSignal,
    ];
  },
);
