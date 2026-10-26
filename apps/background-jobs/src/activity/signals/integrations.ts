import type { IntegrationReconnectSignalSchema } from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { integrationProviderLabel } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { contextOfFacts } from "./conversation";

type IntegrationReconnectSignal = typeof IntegrationReconnectSignalSchema.Type;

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
