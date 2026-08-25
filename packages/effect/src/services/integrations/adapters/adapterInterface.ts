import type { HttpClient } from "@effect/platform";
import type { Duration, Effect } from "effect";
import type { IntegrationAdapterError } from "#errors/index";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { PKCE } from "#schema/pkce";
import type { AnyIntegrationSpecifics, IntegrationAccountIdentity } from "#types/integrations";

type AdapterEffect<A> = Effect.Effect<A, IntegrationAdapterError, HttpClient.HttpClient>;

export interface BuildAuthorizeUrlOptions {
  readonly pkce: PKCE;
  readonly state: string;
  readonly redirectUri: string;
}

export interface CompleteCallbackOptions {
  readonly grant: AuthorizationGrant;
  readonly verifier: string;
  readonly storedState: string;
  readonly redirectUri: string;
}

export interface RefreshOutcome {
  readonly refreshed: boolean;
  readonly specifics: AnyIntegrationSpecifics;
}

export interface IntegrationAdapter {
  readonly composioToolkitSlug: string;
  buildAuthorizeUrl(options: BuildAuthorizeUrlOptions): Effect.Effect<URL, IntegrationAdapterError>;
  completeCallback(options: CompleteCallbackOptions): AdapterEffect<AnyIntegrationSpecifics>;
  needsRefresh(
    specifics: AnyIntegrationSpecifics,
    horizon?: Duration.Duration,
  ): Effect.Effect<boolean>;
  refreshTokenIfExpired(
    specifics: AnyIntegrationSpecifics,
    horizon?: Duration.Duration,
  ): AdapterEffect<RefreshOutcome>;
  readAccountIdentity(
    specifics: AnyIntegrationSpecifics,
  ): AdapterEffect<IntegrationAccountIdentity>;
}
