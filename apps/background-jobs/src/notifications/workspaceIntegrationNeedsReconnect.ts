import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { integrationProviderLabel, integrationToolkitSlug } from "@reintersect/effect/schema";
import { RECONNECT_ONLY_PROVIDERS } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { integrationReconnectSignals } from "#activity/signals/integrations";
import { createNotification } from "#lib/notifications/index";

const WORKFLOW = "workspace-integration-needs-reconnect";

const TAGS = ["integrations"];

const WORKSPACE_ADMIN_ROLES = ["owner", "admin"];

const WorkspaceIntegrationNeedsReconnectPayload = Schema.Struct({
  integrationId: Schema.String,
  failedAt: Schema.Int,
});

type WorkspaceIntegrationNeedsReconnectPayload =
  typeof WorkspaceIntegrationNeedsReconnectPayload.Type;

const loadLostAccess = Effect.fn("WorkspaceIntegrationNeedsReconnectNotification.load")(function* ({
  integrationId,
  failedAt,
}: WorkspaceIntegrationNeedsReconnectPayload) {
  const db = yield* PrismaService;

  const integration = yield* db.workspaceIntegration.findFirst({
    where: {
      id: integrationId,
      provider: { in: [...RECONNECT_ONLY_PROVIDERS] },
      status: "Active",
      refreshFailedAt: new Date(failedAt),
    },
    select: { installedByMemberId: true, organizationId: true, provider: true },
  });

  return Option.fromNullable(integration);
});

export const WorkspaceIntegrationNeedsReconnectNotification = createNotification({
  id: WORKFLOW,
  activity: integrationReconnectSignals,
  payload: WorkspaceIntegrationNeedsReconnectPayload,
  membersToNotify: Effect.fn("WorkspaceIntegrationNeedsReconnectNotification.membersToNotify")(
    function* (payload: WorkspaceIntegrationNeedsReconnectPayload) {
      const db = yield* PrismaService;

      const lost = yield* loadLostAccess(payload);

      if (Option.isNone(lost)) return [];

      const admins = yield* db.member.findMany({
        where: {
          organizationId: lost.value.organizationId,
          role: { in: WORKSPACE_ADMIN_ROLES },
          deactivated: false,
        },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      const adminIds = Array.map(admins, ({ id }) => id);

      return Option.fromNullable(lost.value.installedByMemberId).pipe(
        Option.filter((installer) => Array.contains(adminIds, installer)),
        Option.match({ onNone: () => adminIds, onSome: (installer) => [installer] }),
      );
    },
  ),
  create: Effect.fn("WorkspaceIntegrationNeedsReconnectNotification.create")(function* (
    payload: WorkspaceIntegrationNeedsReconnectPayload,
  ) {
    const lost = yield* loadLostAccess(payload);

    if (Option.isNone(lost)) return;

    const { provider } = lost.value;
    const providerLabel = integrationProviderLabel(provider);

    return {
      deduplicationKey: `${WORKFLOW}:${payload.integrationId}:${payload.failedAt}`,
      tags: TAGS,
      deleteKeys: [],
      readKeys: [],
      subject: m.notifications_integration_reconnect_subject({ providerLabel }),
      body: m.notifications_integration_reconnect_body({ providerLabel }),
      data: {
        integrationId: payload.integrationId,
        provider,
        workflow: WORKFLOW,
        tags: TAGS,
      },
      redirectUrl: `${appUrl}/settings/workspace/integrations/${integrationToolkitSlug(provider)}`,
    };
  }),
});
