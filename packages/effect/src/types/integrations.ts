import type {
  GithubIntegrationAuth,
  IntegrationProvider,
  LinearIntegrationAuth,
} from "@reintersect/database";
import type { Duration, Either, Option } from "effect";
import type { IntegrationAdapterError, IntegrationProviderError, RedisError } from "#errors/index";

export type IntegrationsError = IntegrationAdapterError | IntegrationProviderError | RedisError;

export type AllIntegrationAuthTypes = {
  [IntegrationProvider.Github]: {
    type: GithubIntegrationAuth;
    specifics: "githubProviderSpecifics";
  };
  [IntegrationProvider.Linear]: {
    type: LinearIntegrationAuth;
    specifics: "linearProviderSpecifics";
  };
};

export type IntegrationAuthDBKeys =
  | "connection"
  | "connectionId"
  | "createdAt"
  | "updatedAt"
  | "metadata"
  | "id";

export type IntegrationSpecifics<P extends IntegrationProvider> =
  AllIntegrationAuthTypes[P]["type"];

export type IntegrationSpecificsWithoutDBKeys<P extends IntegrationProvider> = Omit<
  IntegrationSpecifics<P>,
  IntegrationAuthDBKeys
>;

export type IntegrationSpecificsKey<P extends IntegrationProvider> =
  AllIntegrationAuthTypes[P]["specifics"];

export type AnyIntegrationSpecificsKey = IntegrationSpecificsKey<IntegrationProvider>;

export interface IntegrationAccountIdentity {
  readonly accountExternalId: string | null;
  readonly accountLabel: string | null;
}

export interface IntegrationConnectionSummary<P extends IntegrationProvider> {
  readonly id: string;
  readonly provider: P;
  readonly accountLabel: string | null;
  readonly accountExternalId: string | null;
  readonly tokenExpiresAt: Date | null;
  readonly refreshFailedAt: Date | null;
  readonly composioConnectedAccountId: string | null;
  readonly createdAt: Date;
}

export type IntegrationCredentials<P extends IntegrationProvider> =
  IntegrationSpecificsWithoutDBKeys<P> & {
    readonly connectionId: string;
    readonly provider: P;
  };

export interface BeginIntegrationOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
}

export interface CompleteIntegrationOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
  readonly grant: AuthorizationGrantInput;
}

export interface AuthorizationGrantInput {
  readonly code: string | null;
  readonly state: string | null;
  readonly error: string | null;
}

export interface GetIntegrationCredentialsOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
}

export interface DisconnectIntegrationOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
}

export interface EnsureFreshCredentialsOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
  readonly horizon?: Duration.Duration;
}

export interface IntegrationFreshness<P extends IntegrationProvider> {
  readonly connectionId: string;
  readonly provider: P;
  readonly refreshed: boolean;
  readonly tokenExpiresAt: Date | null;
}

export interface EnsureFreshForMemberOptions {
  readonly memberId: string;
  readonly providers?: ReadonlyArray<IntegrationProvider>;
  readonly horizon?: Duration.Duration;
}

export interface FreshnessOutcome<F> {
  readonly provider: IntegrationProvider;
  readonly outcome: Either.Either<Option.Option<F>, IntegrationsError>;
}

export type IntegrationFreshnessOutcome = FreshnessOutcome<
  IntegrationFreshness<IntegrationProvider>
>;
