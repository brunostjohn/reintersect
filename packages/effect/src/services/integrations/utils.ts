import type {
  AnyIntegrationSpecificsKey,
  IntegrationSpecificsWithoutDBKeys,
  MemberIntegrationProvider,
} from "#types/integrations";
import { IntegrationProvider } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { appUrl, backendUrl } from "#utils/appUrl";
import { dev } from "#utils/dev";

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

export const MEMBER_INTEGRATION_PROVIDERS: ReadonlyArray<MemberIntegrationProvider> = [
  IntegrationProvider.Github,
  IntegrationProvider.Linear,
];

export const memberIntegrationProvider = Match.type<IntegrationProvider>().pipe(
  Match.withReturnType<Option.Option<MemberIntegrationProvider>>(),
  Match.whenOr(IntegrationProvider.Github, IntegrationProvider.Linear, (provider) =>
    Option.some(provider),
  ),
  Match.when(IntegrationProvider.Granola, () => Option.none()),
  Match.exhaustive,
);

export const ENSURE_FRESH_CONCURRENCY = 2;

export const tokenExpiryOf = (specifics: object) =>
  "expiresAt" in specifics && specifics.expiresAt instanceof Date ? specifics.expiresAt : null;

export const redirectUriFor = (provider: IntegrationProvider) => {
  const path = `/integrations/${provider.toLowerCase()}/callback`;
  const stackDomain =
    /^https:\/\/dashboard\.([a-z0-9]+(?:-[a-z0-9]+)*\.reintersect\.local):1355$/u.exec(
      new URL(appUrl).origin,
    )?.[1];

  if (dev && stackDomain && new URL(backendUrl).origin === `https://api.${stackDomain}:1355`) {
    return new URL(`/__api${path}`, appUrl).toString();
  }

  return new URL(path, backendUrl).toString();
};

export const collectFreshnessOutcomes = <A, E, R>(
  providers: ReadonlyArray<IntegrationProvider> | undefined,
  ensureOne: (provider: IntegrationProvider) => Effect.Effect<A, E, R>,
) =>
  Effect.forEach(
    providers ?? MEMBER_INTEGRATION_PROVIDERS,
    (provider) =>
      ensureOne(provider).pipe(
        Effect.either,
        Effect.map((outcome) => ({ provider, outcome })),
      ),
    { concurrency: ENSURE_FRESH_CONCURRENCY },
  );

export const providerToSpecificsKey = Match.type<MemberIntegrationProvider>().pipe(
  Match.withReturnType<AnyIntegrationSpecificsKey>(),
  Match.when(Match.is(IntegrationProvider.Github), () => "githubProviderSpecifics"),
  Match.when(Match.is(IntegrationProvider.Linear), () => "linearProviderSpecifics"),
  Match.exhaustive,
);
