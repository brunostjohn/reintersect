import type { ResolveGithubReferenceOptions } from "./types";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Redacted, Schema } from "effect";
import { GithubReferenceTarget } from "#schema/externalReferences/github";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import { readGithubReferenceResponse } from "./http";
import { githubReferenceEndpoint, readGithubReferenceDetails } from "./response";

export class GithubReferences extends Effect.Service<GithubReferences>()("GithubReferences", {
  effect: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;
    const db = yield* PrismaService;
    const integrations = yield* WorkspaceIntegrations;

    return {
      resolve: Effect.fn("GithubReferences.resolve")(
        function* ({ orgId, target }: ResolveGithubReferenceOptions) {
          const validated = yield* Schema.decodeUnknown(GithubReferenceTarget)(target).pipe(
            Effect.catchTag("ParseError", () =>
              Effect.fail(
                new ExternalReferenceInvalidTarget({ message: "Invalid GitHub reference" }),
              ),
            ),
          );

          yield* integrations.ensureFreshForOrg({ orgId, providers: ["Github"] });

          const integration = yield* db.workspaceIntegration
            .findUnique({
              where: { organizationId_provider: { organizationId: orgId, provider: "Github" } },
              include: { githubProviderSpecifics: true },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new ExternalReferenceUnavailable({
                    message: "Unable to read workspace connection",
                  }),
              ),
              Effect.andThen(Option.fromNullable),
              Effect.catchTag("NoSuchElementException", () =>
                Effect.fail(
                  new ExternalReferenceDisconnected({
                    message: "Connect GitHub to this workspace",
                  }),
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

          const client = http.pipe(
            HttpClient.mapRequest((outgoing) =>
              outgoing.pipe(
                HttpClientRequest.bearerToken(Redacted.make(auth.accessToken)),
                HttpClientRequest.setHeader("X-GitHub-Api-Version", "2022-11-28"),
                HttpClientRequest.setHeader("Accept", "application/vnd.github+json"),
              ),
            ),
          );
          const request = HttpClientRequest.get(
            `${GITHUB_API_BASE}${githubReferenceEndpoint(validated)}`,
          );
          const response = yield* client
            .execute(request)
            .pipe(
              Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
              Effect.flatMap(readGithubReferenceResponse),
            );

          return yield* readGithubReferenceDetails(validated, response).pipe(
            Effect.provideService(HttpClient.HttpClient, client),
            Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
          );
        },
        Effect.timeout("10 seconds"),
        Effect.catchTags({
          RequestError: () =>
            Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to reach GitHub" })),
          ResponseError: () =>
            Effect.fail(
              new ExternalReferenceUnavailable({ message: "Unable to read GitHub response" }),
            ),
          ParseError: () =>
            Effect.fail(
              new ExternalReferenceUnavailable({ message: "Unable to read GitHub response" }),
            ),
          TimeoutException: () =>
            Effect.fail(new ExternalReferenceUnavailable({ message: "GitHub request timed out" })),
        }),
      ),
    };
  }),
}) {}
