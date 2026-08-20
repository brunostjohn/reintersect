import type {
  AnyIntegrationSpecificsKey,
  IntegrationSpecificsWithoutDBKeys,
} from "#types/integrations";
import { IntegrationProvider } from "@reintersect/database";
import { Match, Option } from "effect";
import { IntegrationDBConnectionCause, IntegrationProviderError } from "#errors/index";

export const dbFailure = (error: unknown) =>
  new IntegrationProviderError({
    cause: new IntegrationDBConnectionCause({ originalError: Option.some(error) }),
  });

const GITHUB_SPECIFICS_SELECT = {
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  refreshTokenExpiresAt: true,
  accountId: true,
  login: true,
  tokenType: true,
  revokedAt: true,
} as const satisfies Record<keyof IntegrationSpecificsWithoutDBKeys<"Github">, true>;

const LINEAR_SPECIFICS_SELECT = {
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  accountId: true,
  email: true,
  scope: true,
  tokenType: true,
  revokedAt: true,
} as const satisfies Record<keyof IntegrationSpecificsWithoutDBKeys<"Linear">, true>;

export const INTEGRATION_SPECIFICS_INCLUDE = {
  githubProviderSpecifics: { select: GITHUB_SPECIFICS_SELECT },
  linearProviderSpecifics: { select: LINEAR_SPECIFICS_SELECT },
} as const;

export const INTEGRATION_PROVIDERS = Object.values(IntegrationProvider);

export const tokenExpiryOf = <P extends IntegrationProvider>(
  specifics: IntegrationSpecificsWithoutDBKeys<P>,
) => ("expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null);

export const providerToSpecificsKey = Match.type<IntegrationProvider>().pipe(
  Match.withReturnType<AnyIntegrationSpecificsKey>(),
  Match.when(Match.is(IntegrationProvider.Github), () => "githubProviderSpecifics"),
  Match.when(Match.is(IntegrationProvider.Linear), () => "linearProviderSpecifics"),
  Match.exhaustive,
);
