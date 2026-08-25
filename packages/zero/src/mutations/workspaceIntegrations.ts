import { TransactionService } from "@reintersect/effect/clientServices";
import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const DisconnectWorkspaceIntegrationArgsSchema = Schema.Struct({
  provider: IntegrationProviderSchema,
});

export const workspaceIntegrationsClientMutators = {
  disconnect: defineEffectMutator(
    DisconnectWorkspaceIntegrationArgsSchema,
    Effect.fn("workspaceIntegrations.disconnect.client")(function* ({
      args: { provider },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      const integration = yield* tx
        .run(
          builder.workspaceIntegration
            .where("organizationId", "=", orgId)
            .where("provider", "=", provider)
            .whereExists("organization", (organization) =>
              organization.whereExists("members", (member) =>
                member
                  .where("id", "=", memberId)
                  .where("deactivated", "=", false)
                  .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin"))),
              ),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.workspaceIntegration.delete({ id: integration.id });
    }),
  ),
};
