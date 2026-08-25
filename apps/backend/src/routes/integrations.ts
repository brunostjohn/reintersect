import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import { mapIntegrationFailure, requireAdminOrOwner } from "./integrations.utils";

export const IntegrationsRPCLive = IntegrationsRPC.toLayer(
  Effect.gen(function* () {
    const workspaceIntegrations = yield* WorkspaceIntegrations;

    return {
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
