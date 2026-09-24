import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import type { MemberIntegrationProvider } from "#types/integrations";
import { Effect } from "effect";
import { generateOAuthState, pkceFailure } from "#services/integrations/failures";
import { putSetupSession } from "#services/integrations/setupSession";
import { generatePkce } from "#utils/pkce";

export interface BeginFlowOptions {
  readonly provider: MemberIntegrationProvider;
  readonly memberId: string;
  readonly adapter: IntegrationAdapter;
  readonly redirectUri: string;
  readonly returnTo: string | null;
}

export const startFlow = Effect.fn("integrations.beginFlow.start")(function* ({
  provider,
  memberId,
  adapter,
  redirectUri,
  returnTo,
}: BeginFlowOptions) {
  const pkce = yield* generatePkce.pipe(Effect.mapError(pkceFailure));

  const state = yield* generateOAuthState;

  const authorizeUrl = yield* adapter.buildAuthorizeUrl({ pkce, state, redirectUri });

  yield* putSetupSession({ provider, memberId, state, verifier: pkce.verifier, returnTo });

  return { authorizeUrl: authorizeUrl.toString() };
});
