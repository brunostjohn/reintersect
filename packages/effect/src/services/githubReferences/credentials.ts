import type { PrismaService } from "@reintersect/database";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Clock, Effect, Option, Redacted } from "effect";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { openIntegrationSecrets } from "#services/integrations/secrets";

type Database = Effect.Effect.Success<typeof PrismaService>;

export const githubReferenceClient = (client: HttpClient.HttpClient, token: string) =>
  client.pipe(
    HttpClient.mapRequest((outgoing) =>
      outgoing.pipe(
        HttpClientRequest.bearerToken(Redacted.make(token)),
        HttpClientRequest.setHeader("X-GitHub-Api-Version", "2022-11-28"),
        HttpClientRequest.setHeader("Accept", "application/vnd.github+json"),
      ),
    ),
  );

export const githubReferenceRequestInit = { redirect: "manual" } satisfies globalThis.RequestInit;

export const provideGithubReferenceClient =
  (client: HttpClient.HttpClient) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.provideService(FetchHttpClient.RequestInit, githubReferenceRequestInit),
    );

export interface ReadInstallationCredentialOptions {
  readonly db: Database;
  readonly orgId: string;
}

export const readGithubInstallationCredential = Effect.fn(
  "GithubReferences.readInstallationCredential",
)(function* ({ db, orgId }: ReadInstallationCredentialOptions) {
  const integration = yield* db.workspaceIntegration
    .findUnique({
      where: { organizationId_provider: { organizationId: orgId, provider: "Github" } },
      include: { githubProviderSpecifics: true },
    })
    .pipe(
      Effect.mapError(
        () => new ExternalReferenceUnavailable({ message: "Unable to read workspace connection" }),
      ),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new ExternalReferenceDisconnected({ message: "Connect GitHub to this workspace" }),
        ),
      ),
    );
  const auth = integration.githubProviderSpecifics;
  const now = yield* Clock.currentTimeMillis;

  if (integration.status !== "Active" || !auth || auth.revokedAt || auth.suspendedAt)
    return yield* new ExternalReferenceDisconnected({
      message: "Reconnect GitHub to this workspace",
    });
  if (!auth.expiresAt || auth.expiresAt.getTime() <= now)
    return yield* new ExternalReferenceUnavailable({
      message: "GitHub connection is refreshing; try again",
    });

  const { accessToken } = yield* openIntegrationSecrets(
    { tier: "workspace", ownerId: orgId, provider: "Github" },
    { accessToken: auth.accessToken },
  );

  return { accessToken, accountLogin: integration.accountLabel ?? null };
});

export interface ReadPersonalCredentialOptions {
  readonly db: Database;
  readonly memberId: string | undefined;
}

export const readGithubPersonalCredential = Effect.fn("GithubReferences.readPersonalCredential")(
  function* ({ db, memberId }: ReadPersonalCredentialOptions) {
    if (memberId === undefined) return Option.none<string>();

    const connection = yield* db.integrationConnection
      .findUnique({
        where: { memberId_provider: { memberId, provider: "Github" } },
        include: { githubProviderSpecifics: true },
      })
      .pipe(Effect.option);
    const now = yield* Clock.currentTimeMillis;

    const stored = Option.flatMap(connection, Option.fromNullable).pipe(
      Option.flatMap((row) => {
        const auth = row.githubProviderSpecifics;

        if (!auth || auth.revokedAt) return Option.none<string>();

        return auth.expiresAt && auth.expiresAt.getTime() <= now
          ? Option.none<string>()
          : Option.some(auth.accessToken);
      }),
    );

    return yield* Effect.transposeMapOption(stored, (accessToken) =>
      openIntegrationSecrets(
        { tier: "member", ownerId: memberId, provider: "Github" },
        { accessToken },
      ).pipe(Effect.map((opened) => opened.accessToken)),
    );
  },
);
