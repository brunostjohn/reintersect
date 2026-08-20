import type { HttpClient } from "@effect/platform";
import type { IntegrationProvider } from "@reintersect/database";
import type { Duration, Effect } from "effect";
import type { IntegrationAdapterError } from "#errors/index";
import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { PKCE } from "#schema/pkce";
import type {
  IntegrationAccountIdentity,
  IntegrationSpecificsWithoutDBKeys,
} from "#types/integrations";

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

export interface RefreshOutcome<P extends IntegrationProvider> {
  readonly refreshed: boolean;
  readonly specifics: IntegrationSpecificsWithoutDBKeys<P>;
}

export interface IntegrationAdapter<P extends IntegrationProvider> {
  readonly composioToolkitSlug: string;
  readonly buildAuthorizeUrl: (
    options: BuildAuthorizeUrlOptions,
  ) => Effect.Effect<URL, IntegrationAdapterError>;
  readonly completeCallback: (
    options: CompleteCallbackOptions,
  ) => AdapterEffect<IntegrationSpecificsWithoutDBKeys<P>>;
  readonly needsRefresh: (
    specifics: IntegrationSpecificsWithoutDBKeys<P>,
    horizon?: Duration.Duration,
  ) => Effect.Effect<boolean>;
  readonly refreshTokenIfExpired: (
    specifics: IntegrationSpecificsWithoutDBKeys<P>,
    horizon?: Duration.Duration,
  ) => AdapterEffect<RefreshOutcome<P>>;
  readonly readAccountIdentity: (
    specifics: IntegrationSpecificsWithoutDBKeys<P>,
  ) => AdapterEffect<IntegrationAccountIdentity>;
}
