import type { IntegrationProvider } from "@reintersect/database";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import { Effect } from "effect";
import { linkComposioAccount } from "#services/integrations/composioSync";
import {
  persistCredentials,
  recordComposioAccount,
} from "#services/integrations/persistCredentials";
import { clearSetupSession, readSetupSession } from "#services/integrations/setupSession";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface CompleteFlowOptions<P extends IntegrationProvider> {
  readonly provider: P;
  readonly memberId: string;
  readonly adapter: IntegrationAdapter<P>;
  readonly grant: AuthorizationGrant;
  readonly redirectUri: string;
}

export const completeFlow = Effect.fn("integrations.completeFlow")(function* <
  P extends IntegrationProvider,
>({ provider, memberId, adapter, grant, redirectUri }: CompleteFlowOptions<P>) {
  const session = yield* readSetupSession({ provider, memberId });

  const specifics = yield* adapter.completeCallback({
    grant,
    verifier: session.verifier,
    storedState: session.state,
    redirectUri,
  });

  const identity = yield* adapter.readAccountIdentity(specifics);

  const connection = yield* persistCredentials({ memberId, provider, specifics, identity });

  yield* clearSetupSession({ provider, memberId }).pipe(
    logAndIgnoreFailure({ label: "integrations.completeFlow.clearSetupSession" }),
  );

  yield* linkComposioAccount({ memberId, provider, accessToken: specifics.accessToken }).pipe(
    Effect.andThen((composioConnectedAccountId) =>
      recordComposioAccount({ connectionId: connection.id, composioConnectedAccountId }),
    ),
    logAndIgnoreFailure({ label: "integrations.completeFlow.linkComposioAccount" }),
  );

  return {
    connectionId: connection.id,
    accountLabel: identity.accountLabel,
    returnTo: session.returnTo,
  };
});
