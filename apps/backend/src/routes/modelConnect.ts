import type { ModelProvider } from "@reintersect/database";
import type { ConnectOutcome, SetupFlowKind } from "@reintersect/effect/schema";
import type { ModelConnectOwner } from "#rpc";
import {
  AnalyticsService,
  refreshWorkspacePoolStatus,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { refreshAvailableModels } from "#availableModelsCache";
import { CurrentPaid } from "#client";
import { scheduleActivation } from "#marketing/scheduling";
import { requireAdminOrOwner } from "#routes/integrations.utils";

interface ConnectedAccountsOptions {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly outcome: ConnectOutcome;
}

interface RecordConnectedOptions {
  readonly owner: ModelConnectOwner;
  readonly provider: ModelProvider;
  readonly flowKind: SetupFlowKind;
  readonly outcome: ConnectOutcome;
  readonly email: Option.Option<string>;
}

const connectedAccounts = Effect.fn("ModelRPCLive.connectedAccounts")(function* ({
  userId,
  provider,
  outcome,
}: ConnectedAccountsOptions) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  const accountCount = yield* umc
    .listAccounts({
      owner: UserModelCredentials.CredentialOwner.User({ userId }),
      credentialsType: provider,
    })
    .pipe(
      Effect.map(Array.length),
      Effect.tapError((error) =>
        Effect.logWarning("Failed to count model accounts for analytics", {
          provider,
          reason: error._tag,
        }),
      ),
      Effect.orElseSucceed(() => 1),
    );

  return {
    is_additional_account: outcome === "Added" && accountCount > 1,
    account_count: accountCount,
  };
});

export const resolveConnectOwner = Effect.fn("ModelRPCLive.resolveConnectOwner")(function* (
  owner: ModelConnectOwner,
) {
  const { org, member, user } = yield* CurrentPaid;

  return yield* Effect.if(owner === "workspace", {
    onTrue: () =>
      requireAdminOrOwner(member).pipe(
        Effect.as({
          credentialOwner: UserModelCredentials.CredentialOwner.Workspace({
            organizationId: org.id,
          }),
          connectedByMemberId: Option.some(member.id),
        }),
      ),
    onFalse: () =>
      Effect.succeed({
        credentialOwner: UserModelCredentials.CredentialOwner.User({ userId: user.id }),
        connectedByMemberId: Option.none<string>(),
      }),
  });
});

export const recordConnected = Effect.fn("ModelRPCLive.recordConnected")(function* ({
  owner,
  provider,
  flowKind,
  outcome,
  email,
}: RecordConnectedOptions) {
  const analytics = yield* AnalyticsService;
  const { org, member, user } = yield* CurrentPaid;

  const session = analytics.sessionFromAuth({ user, member, org });

  if (owner === "workspace") {
    yield* refreshWorkspacePoolStatus(org.id).pipe(
      Effect.catchTag("UserModelCredentialsProviderError", (error) =>
        Effect.logWarning("Couldn't refresh the workspace pool status after a connect", {
          provider,
          reason: error.cause._tag,
        }),
      ),
    );
    yield* session
      .capture("workspace_model_account_connected", {
        model_provider: provider,
        flow_kind: flowKind,
      })
      .pipe(Effect.when(() => outcome === "Added"));

    return;
  }

  yield* refreshAvailableModels(user.id);

  const accounts = yield* connectedAccounts({ userId: user.id, provider, outcome });

  yield* session.capture("model_provider_connected", {
    model_provider: provider,
    flow_kind: flowKind,
    email_domain: Option.getOrUndefined(
      Option.flatMap(email, (address) => Array.get(address.split("@"), 1)),
    ),
    ...accounts,
    $set_once: { first_model_provider_connected_at: new Date() },
  });

  yield* scheduleActivation("providerConnected", user.id);
});
