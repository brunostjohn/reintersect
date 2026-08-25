import type { IntegrationConnection } from "#schema/index";
import { Integrations, WorkspaceIntegrations } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import {
  mapIntegrationFailure,
  requireAdminOrOwner,
  toolkitSlugForProvider,
} from "./integrations.utils";

export const IntegrationsRPCLive = IntegrationsRPC.toLayer(
  Effect.gen(function* () {
    const integrations = yield* Integrations;
    const workspaceIntegrations = yield* WorkspaceIntegrations;

    return {
      ListIntegrations: Effect.fn("integrations.listIntegrations")(function* () {
        const { member } = yield* CurrentPaid;

        const connections = yield* integrations
          .listForMember(member.id)
          .pipe(mapIntegrationFailure({ provider: "Github", operation: "listForMember" }));

        return connections.map(
          (connection) =>
            ({
              id: connection.id,
              provider: connection.provider,
              toolkitSlug: toolkitSlugForProvider(connection.provider),
              accountLabel: connection.accountLabel,
              tokenExpiresAt: connection.tokenExpiresAt?.toISOString() ?? null,
              needsReauthentication: connection.refreshFailedAt !== null,
              sharedWithComposio: connection.composioConnectedAccountId !== null,
              createdAt: connection.createdAt.toISOString(),
            }) satisfies IntegrationConnection,
        );
      }),

      BeginIntegration: Effect.fn("integrations.beginIntegration")(function* ({
        provider,
        returnTo,
      }) {
        const { member } = yield* CurrentPaid;

        return yield* integrations
          .begin({ memberId: member.id, provider, returnTo: returnTo ?? null })
          .pipe(mapIntegrationFailure({ provider, operation: "begin" }));
      }),

      ReconcileGithubInstallation: Effect.fn("integrations.reconcileGithubInstallation")(
        function* () {
          const { member } = yield* CurrentPaid;

          return yield* integrations
            .reconcileGithubInstallation({ memberId: member.id, requested: false })
            .pipe(
              mapIntegrationFailure({
                provider: "Github",
                operation: "reconcileGithubInstallation",
              }),
            );
        },
      ),

      BeginWorkspaceIntegration: Effect.fn("integrations.beginWorkspaceIntegration")(function* ({
        provider,
        returnTo,
      }) {
        const { org, member } = yield* CurrentPaid;

        yield* requireAdminOrOwner(member);

        return yield* workspaceIntegrations
          .begin({ orgId: org.id, memberId: member.id, provider, returnTo: returnTo ?? null })
          .pipe(mapIntegrationFailure({ provider, operation: "beginWorkspace" }));
      }),
    };
  }),
);
