import type { IntegrationProvider } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  composioWorkspaceUserId,
  linkComposioAccountAndRecord,
  pushComposioToken,
} from "#services/integrations/composioSync";
import { memberIntegrationProvider } from "#services/integrations/utils";
import { recordWorkspaceComposioAccount } from "#services/workspaceIntegrations/persist";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface SyncWorkspaceComposioOptions {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly integrationId: string;
  readonly composioConnectedAccountId: string | null;
  readonly accessToken: string;
}

export const syncWorkspaceComposio = Effect.fn("workspaceIntegrations.composioLink.sync")(
  function* ({
    orgId,
    provider,
    integrationId,
    composioConnectedAccountId,
    accessToken,
  }: SyncWorkspaceComposioOptions) {
    const composioProvider = memberIntegrationProvider(provider);

    if (Option.isNone(composioProvider)) return;

    yield* Option.match(Option.fromNullable(composioConnectedAccountId), {
      onNone: () =>
        linkComposioAccountAndRecord({
          composioUserId: composioWorkspaceUserId(orgId),
          provider: composioProvider.value,
          accessToken,
          record: (accountId) =>
            recordWorkspaceComposioAccount({
              integrationId,
              composioConnectedAccountId: accountId,
            }),
        }).pipe(
          logAndIgnoreFailure({
            label: "workspaceIntegrations.composioLink.link",
            context: { provider },
          }),
        ),
      onSome: (accountId) =>
        pushComposioToken({ composioConnectedAccountId: accountId, accessToken }).pipe(
          logAndIgnoreFailure({
            label: "workspaceIntegrations.composioLink.push",
            context: { provider },
          }),
        ),
    });
  },
);
