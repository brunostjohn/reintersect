import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import { Effect } from "effect";
import { generateOAuthState, pkceFailure } from "#services/integrations/failures";
import { putSetupSession } from "#services/integrations/setupSession";
import { generatePkce } from "#utils/pkce";

export interface BeginFlowOptions<P extends IntegrationProvider> {
  readonly provider: P;
  readonly memberId: string;
  readonly adapter: IntegrationAdapter<P>;
  readonly redirectUri: string;
  readonly returnTo: string | null;
}

export const startFlow = Effect.fn("integrations.beginFlow.start")(function* <
  P extends IntegrationProvider,
>({ provider, memberId, adapter, redirectUri, returnTo }: BeginFlowOptions<P>) {
  const pkce = yield* generatePkce.pipe(Effect.mapError(pkceFailure));

  const state = yield* generateOAuthState;

  const authorizeUrl = yield* adapter.buildAuthorizeUrl({ pkce, state, redirectUri });

  yield* putSetupSession({ provider, memberId, state, verifier: pkce.verifier, returnTo });

  return { authorizeUrl: authorizeUrl.toString() };
});
