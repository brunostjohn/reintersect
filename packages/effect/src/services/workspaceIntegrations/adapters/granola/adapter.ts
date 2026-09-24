import type { WorkspaceIntegrationAdapter } from "#services/workspaceIntegrations/adapters/adapterInterface";
import { Effect } from "effect";
import { misconfigured } from "#services/integrations/failures";
import { NOTHING_RECONCILED } from "#services/workspaceIntegrations/webhookReconcile";

const granolaHasNoOAuthFlow = Effect.fail(
  misconfigured(new Error("Granola connects with a workspace API key instead of an OAuth flow")),
);

export const GranolaWorkspaceAdapter = {
  buildAuthorizeUrl: () => granolaHasNoOAuthFlow,

  complete: () => granolaHasNoOAuthFlow,

  needsRefresh: () => Effect.succeed(false),

  refreshUnderLock: () => granolaHasNoOAuthFlow,

  reconcileWebhook: () => Effect.succeed(NOTHING_RECONCILED),
} satisfies WorkspaceIntegrationAdapter;
