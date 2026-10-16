import type {
  GithubIntegrationAuth,
  IntegrationProvider,
  LinearIntegrationAuth,
} from "@reintersect/database";
import type { Duration, Either, Option } from "effect";
import type { IntegrationAdapterError, IntegrationProviderError, RedisError } from "#errors/index";

export type IntegrationsError = IntegrationAdapterError | IntegrationProviderError | RedisError;

export type MemberIntegrationProvider = Exclude<IntegrationProvider, "Granola">;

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

export type IntegrationSpecifics<P extends MemberIntegrationProvider> =
  AllIntegrationAuthTypes[P]["type"];

export type IntegrationSpecificsWithoutDBKeys<P extends MemberIntegrationProvider> = Omit<
  IntegrationSpecifics<P>,
  IntegrationAuthDBKeys
>;

export type IntegrationSpecificsKey<P extends MemberIntegrationProvider> =
  AllIntegrationAuthTypes[P]["specifics"];

export type AnyIntegrationSpecificsKey = IntegrationSpecificsKey<MemberIntegrationProvider>;

export type AnyIntegrationSpecifics =
  | IntegrationSpecificsWithoutDBKeys<"Github">
  | IntegrationSpecificsWithoutDBKeys<"Linear">;

export type IntegrationSecretTier = "member" | "workspace";

export type IntegrationSecretField = "accessToken" | "refreshToken" | "webhookSecret";

export interface IntegrationSecretBinding {
  readonly tier: IntegrationSecretTier;
  readonly ownerId: string;
  readonly provider: IntegrationProvider;
}

export interface IntegrationSecretColumns {
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly webhookSecret?: string | null;
}

export interface IntegrationAccountIdentity {
  readonly accountExternalId: string | null;
  readonly accountLabel: string | null;
}

export interface IntegrationConnectionSummary {
  readonly id: string;
  readonly provider: IntegrationProvider;
  readonly accountLabel: string | null;
  readonly accountExternalId: string | null;
  readonly tokenExpiresAt: Date | null;
  readonly refreshFailedAt: Date | null;
  readonly composioConnectedAccountId: string | null;
  readonly createdAt: Date;
}

export type IntegrationCredentials = AnyIntegrationSpecifics & {
  readonly connectionId: string;
  readonly provider: IntegrationProvider;
};

export interface BeginIntegrationOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
}

export interface CompleteIntegrationOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
  readonly grant: AuthorizationGrantInput;
}

export interface AuthorizationGrantInput {
  readonly code: string | null;
  readonly state: string | null;
  readonly error: string | null;
}

export interface GetIntegrationCredentialsOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
}

export interface DisconnectIntegrationOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
}

export interface EnsureFreshCredentialsOptions {
  readonly memberId: string;
  readonly provider: IntegrationProvider;
  readonly horizon?: Duration.Duration;
}

export interface IntegrationFreshness {
  readonly connectionId: string;
  readonly provider: IntegrationProvider;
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

export type IntegrationFreshnessOutcome = FreshnessOutcome<IntegrationFreshness>;
