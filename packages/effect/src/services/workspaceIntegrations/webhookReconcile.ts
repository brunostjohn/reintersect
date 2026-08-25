import type { IntegrationProvider, WorkspaceIntegration } from "@reintersect/database";
import type { WebhookReconcileOutcome } from "#types/workspaceIntegrations";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { unlinkComposioAccount } from "#services/integrations/composioSync";
import { dbFailure } from "#services/integrations/failures";
import { workspaceSpecificsPatch } from "#services/workspaceIntegrations/specificsWrite";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export const NOTHING_RECONCILED: WebhookReconcileOutcome = { reconciled: 0 };

export type ReconcileTarget = Pick<WorkspaceIntegration, "id" | "composioConnectedAccountId">;

export const revokeWorkspaceIntegration = Effect.fn(
  "workspaceIntegrations.webhookReconcile.revoke",
)(function* (integration: ReconcileTarget, provider: IntegrationProvider) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* db.workspaceIntegration
    .update({
      where: { id: integration.id },
      data: {
        status: "Revoked",
        tokenExpiresAt: null,
        composioConnectedAccountId: null,
        ...workspaceSpecificsPatch(provider, { revokedAt: new Date(now) }),
      },
    })
    .pipe(Effect.mapError(dbFailure));

  yield* Effect.transposeMapOption(
    Option.fromNullable(integration.composioConnectedAccountId),
    (id) =>
      unlinkComposioAccount(id).pipe(
        logAndIgnoreFailure({ label: "workspaceIntegrations.webhookReconcile.unlink" }),
      ),
  );
});
