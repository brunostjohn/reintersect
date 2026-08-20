import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import { Effect, Option } from "effect";
import { IntegrationFailedToGeneratePKCECause, IntegrationProviderError } from "#errors/index";
import { putSetupSession } from "#services/integrations/setupSession";
import { generatePkce, generateState } from "#utils/pkce";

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
  const pkce = yield* generatePkce.pipe(
    Effect.mapError(
      (e) =>
        new IntegrationProviderError({
          cause: new IntegrationFailedToGeneratePKCECause({ originalError: Option.some(e) }),
        }),
    ),
  );

  const state = generateState();

  const authorizeUrl = yield* adapter.buildAuthorizeUrl({ pkce, state, redirectUri });

  yield* putSetupSession({ provider, memberId, state, verifier: pkce.verifier, returnTo });

  return { authorizeUrl: authorizeUrl.toString() };
});
