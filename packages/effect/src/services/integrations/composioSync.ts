import type { IntegrationProvider } from "@reintersect/database";
import { AuthScheme } from "@composio/core";
import { Config, Effect, Match, Option } from "effect";
import { IntegrationMisconfiguredCause, IntegrationProviderError } from "#errors/index";
import { Composio } from "#services/composio/index";
import { recordComposioAccount } from "#services/integrations/persistCredentials";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const authConfigIdKey = Match.type<IntegrationProvider>().pipe(
  Match.when(Match.is("Github"), () => "COMPOSIO_GITHUB_AUTH_CONFIG_ID"),
  Match.when(Match.is("Linear"), () => "COMPOSIO_LINEAR_AUTH_CONFIG_ID"),
  Match.exhaustive,
);

export const readAuthConfigId = Effect.fn("integrations.composioSync.readAuthConfigId")(function* (
  provider: IntegrationProvider,
) {
  return yield* Config.string(authConfigIdKey(provider)).pipe(
    Effect.mapError(
      (e) =>
        new IntegrationProviderError({
          cause: new IntegrationMisconfiguredCause({ originalError: Option.some(e) }),
        }),
    ),
  );
});

export interface LinkComposioAccountOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
  readonly accessToken: string;
}

export const linkComposioAccount = Effect.fn("integrations.composioSync.link")(function* ({
  memberId,
  provider,
  accessToken,
}: LinkComposioAccountOptions) {
  const composio = yield* Composio;

  const authConfigId = yield* readAuthConfigId(provider);

  const request = yield* composio.connectedAccounts.initiate({
    userId: memberId,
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

export const unlinkComposioAccount = Effect.fn("integrations.composioSync.unlink")(function* (
  composioConnectedAccountId: string,
) {
  const composio = yield* Composio;

  yield* composio.connectedAccounts.delete(composioConnectedAccountId);
});

export interface LinkConnectionOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
  readonly connectionId: string;
  readonly accessToken: string;
}

export const linkComposioAccountForConnection = Effect.fn(
  "integrations.composioSync.linkForConnection",
)(function* ({ memberId, provider, connectionId, accessToken }: LinkConnectionOptions) {
  const composioConnectedAccountId = yield* linkComposioAccount({
    memberId,
    provider,
    accessToken,
  });

  yield* recordComposioAccount({ connectionId, composioConnectedAccountId }).pipe(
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
});
