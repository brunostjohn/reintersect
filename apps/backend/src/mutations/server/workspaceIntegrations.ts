import { TransactionService } from "@reintersect/effect/clientServices";
import { integrationToolkitSlug } from "@reintersect/effect/schema";
import { AnalyticsService, unlinkComposioAccount } from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  DisconnectWorkspaceIntegrationArgsSchema,
  workspaceIntegrationsClientMutators,
} from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const workspaceIntegrationsServerMutators = {
  disconnect: defineServerEffectMutator(
    DisconnectWorkspaceIntegrationArgsSchema,
    Effect.fn("workspaceIntegrations.disconnect.server")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const integration = yield* tx
        .run(
          builder.workspaceIntegration
            .where("organizationId", "=", ctx.orgId)
            .where("provider", "=", provider)
            .whereExists("organization", (organization) =>
              organization.whereExists("members", (member) =>
                member
                  .where("id", "=", ctx.memberId)
                  .where("deactivated", "=", false)
                  .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin"))),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* workspaceIntegrationsClientMutators.disconnect.effect({ args: { provider }, ctx });

      yield* Effect.transposeMapOption(
        Option.fromNullable(integration.composioConnectedAccountId),
        (composioConnectedAccountId) =>
          defer(
            unlinkComposioAccount(composioConnectedAccountId).pipe(
              logAndIgnoreFailure({
                label: "workspaceIntegrations.disconnect.server.unlinkComposioAccount",
              }),
            ),
          ),
      );

      yield* defer(
        session.capture("connection_removed", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "workspace",
        }),
      );
    }),
  ),
};
