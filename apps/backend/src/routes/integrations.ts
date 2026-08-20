import type { IntegrationConnection } from "#schema/index";
import { Integrations } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { ensureAgentsEnabled } from "#agentsFeature";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import { mapIntegrationFailure, toolkitSlugForProvider } from "./integrations.utils";

export const IntegrationsRPCLive = IntegrationsRPC.toLayer(
  Effect.gen(function* () {
    const integrations = yield* Integrations;

    return {
      ListIntegrations: Effect.fn("integrations.listIntegrations")(function* () {
        const { member, user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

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
        const { member, user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        return yield* integrations
          .begin({ memberId: member.id, provider, returnTo: returnTo ?? null })
          .pipe(mapIntegrationFailure({ provider, operation: "begin" }));
      }),

      ReconcileGithubInstallation: Effect.fn("integrations.reconcileGithubInstallation")(
        function* () {
          const { member, user, org } = yield* CurrentPaid;

          yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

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
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
