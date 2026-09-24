import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import type { MemberIntegrationProvider } from "#types/integrations";
import { Effect } from "effect";
import { linkComposioAccountForConnection } from "#services/integrations/composioSync";
import { persistCredentials } from "#services/integrations/persistCredentials";
import { clearSetupSession, readSetupSession } from "#services/integrations/setupSession";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

export interface CompleteFlowOptions {
  readonly provider: MemberIntegrationProvider;
  readonly memberId: string;
  readonly adapter: IntegrationAdapter;
  readonly grant: AuthorizationGrant;
  readonly redirectUri: string;
}

export const completeFlow = Effect.fn("integrations.completeFlow")(function* ({
  provider,
  memberId,
  adapter,
  grant,
  redirectUri,
}: CompleteFlowOptions) {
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

  yield* linkComposioAccountForConnection({
    memberId,
    provider,
    connectionId: connection.id,
    accessToken: specifics.accessToken,
  }).pipe(logAndIgnoreFailure({ label: "integrations.completeFlow.linkComposioAccount" }));

  return {
    connectionId: connection.id,
    accountLabel: identity.accountLabel,
    returnTo: session.returnTo,
  };
});
