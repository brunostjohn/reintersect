import type { PrismaService } from "@reintersect/database";
import type { IntegrationsError, MemberIntegrationProvider } from "#types/integrations";
import { AuthScheme } from "@composio/core";
import { Config, Effect, Match, Option } from "effect";
import { Composio } from "#services/composio/index";
import { providerMisconfigured } from "#services/integrations/failures";
import { recordComposioAccount } from "#services/integrations/persistCredentials";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const authConfigIdKey = Match.type<MemberIntegrationProvider>().pipe(
  Match.when(Match.is("Github"), () => "COMPOSIO_GITHUB_AUTH_CONFIG_ID"),
  Match.when(Match.is("Linear"), () => "COMPOSIO_LINEAR_AUTH_CONFIG_ID"),
  Match.exhaustive,
);

export const readAuthConfigId = Effect.fn("integrations.composioSync.readAuthConfigId")(function* (
  provider: MemberIntegrationProvider,
) {
  return yield* Config.string(authConfigIdKey(provider)).pipe(
    Effect.mapError(providerMisconfigured),
  );
});

export const composioWorkspaceUserId = (orgId: string) => `workspace-${orgId}`;

export interface LinkComposioAccountOptions {
  readonly composioUserId: string;
  readonly provider: MemberIntegrationProvider;
  readonly accessToken: string;
}

export const linkComposioAccount = Effect.fn("integrations.composioSync.link")(function* ({
  composioUserId,
  provider,
  accessToken,
}: LinkComposioAccountOptions) {
  const composio = yield* Composio;

  const authConfigId = yield* readAuthConfigId(provider);

  const request = yield* composio.connectedAccounts.initiate({
    userId: composioUserId,
    authConfigId,
    options: { config: AuthScheme.BearerToken({ token: accessToken }), allowMultiple: false },
  });

  return request.id;
});

export interface PushComposioTokenOptions {
  readonly composioConnectedAccountId: string;
  readonly accessToken: string;
}

export const pushComposioToken = Effect.fn("integrations.composioSync.push")(function* ({
  composioConnectedAccountId,
  accessToken,
}: PushComposioTokenOptions) {
  const composio = yield* Composio;

  yield* composio.connectedAccounts.patchBearerToken(composioConnectedAccountId, accessToken);
});

export const syncComposioToken = (composioConnectedAccountId: string | null, accessToken: string) =>
  Effect.transposeMapOption(Option.fromNullable(composioConnectedAccountId), (id) =>
    pushComposioToken({ composioConnectedAccountId: id, accessToken }).pipe(
      logAndIgnoreFailure({ label: "integrations.composioSync.pushToken" }),
    ),
  );

export const unlinkComposioAccount = Effect.fn("integrations.composioSync.unlink")(function* (
  composioConnectedAccountId: string,
) {
  const composio = yield* Composio;

  yield* composio.connectedAccounts.delete(composioConnectedAccountId);
});

export interface LinkAndRecordOptions {
  readonly composioUserId: string;
  readonly provider: MemberIntegrationProvider;
  readonly accessToken: string;
  readonly record: (
    composioConnectedAccountId: string,
  ) => Effect.Effect<void, IntegrationsError, PrismaService>;
}

export const linkComposioAccountAndRecord = Effect.fn("integrations.composioSync.linkAndRecord")(
  function* ({ composioUserId, provider, accessToken, record }: LinkAndRecordOptions) {
    const composioConnectedAccountId = yield* linkComposioAccount({
      composioUserId,
      provider,
      accessToken,
    });

    yield* record(composioConnectedAccountId).pipe(
      logAndIgnoreFailure({
        label: "integrations.composioSync.recordComposioAccount",
        context: { provider },
        onFailure: () =>
          unlinkComposioAccount(composioConnectedAccountId).pipe(
            logAndIgnoreFailure({
              label: "integrations.composioSync.orphanedComposioAccount",
              context: { provider },
            }),
          ),
      }),
    );
  },
);

export interface LinkConnectionOptions {
  readonly memberId: string;
  readonly provider: MemberIntegrationProvider;
  readonly connectionId: string;
  readonly accessToken: string;
}

export const linkComposioAccountForConnection = ({
  memberId,
  provider,
  connectionId,
  accessToken,
}: LinkConnectionOptions) =>
  linkComposioAccountAndRecord({
    composioUserId: memberId,
    provider,
    accessToken,
    record: (composioConnectedAccountId) =>
      recordComposioAccount({ connectionId, composioConnectedAccountId }),
  });
