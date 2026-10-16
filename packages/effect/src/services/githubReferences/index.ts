import type {
  ReadGithubMaterialOptions,
  ResolveGithubReferenceOptions,
  SearchGithubOptions,
} from "./types";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import {
  GithubReferenceTarget,
  GithubSearchQuery,
  type GithubSearchResults,
} from "#schema/externalReferences/github";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import {
  githubReferenceClient,
  provideGithubReferenceClient,
  readGithubInstallationCredential,
  readGithubPersonalCredential,
} from "./credentials";
import { readGithubReferenceResponse } from "./http";
import { readGithubMaterial } from "./material";
import { githubReferenceEndpoint, readGithubReferenceDetails } from "./response";
import {
  githubRepositoryMatches,
  githubSearchScope,
  githubSearchWants,
  readGithubCodeSearch,
  readGithubIssueSearch,
  readGithubPullRequestSearch,
} from "./search";

const EMPTY_SEARCH_LEAF = { items: [], truncated: false };

const MATERIAL_BUDGET = "30 seconds";

const githubReadErrors = {
  RequestError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to reach GitHub" })),
  ResponseError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read GitHub response" })),
  ParseError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read GitHub response" })),
  TimeoutException: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "GitHub request timed out" })),
} as const;

export class GithubReferences extends Effect.Service<GithubReferences>()("GithubReferences", {
  effect: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;
    const db = yield* PrismaService;
    const integrations = yield* WorkspaceIntegrations;
    const secrets = yield* AppSecretsEncryption;

    const readCredential = Effect.fn("GithubReferences.readCredential")(function* (orgId: string) {
      yield* integrations.ensureFreshForOrg({ orgId, providers: ["Github"] });

      return yield* readGithubInstallationCredential({ db, orgId }).pipe(
        Effect.provideService(AppSecretsEncryption, secrets),
      );
    });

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

          const { accessToken } = yield* readCredential(orgId);
          const client = githubReferenceClient(http, accessToken);
          const request = HttpClientRequest.get(
            `${GITHUB_API_BASE}${githubReferenceEndpoint(validated)}`,
          );
          const response = yield* client
            .execute(request)
            .pipe(
              provideGithubReferenceClient(client),
              Effect.flatMap(readGithubReferenceResponse),
            );

          return yield* readGithubReferenceDetails(validated, response).pipe(
            provideGithubReferenceClient(client),
          );
        },
        Effect.timeout("10 seconds"),
        Effect.catchTags(githubReadErrors),
      ),
      readMaterial: Effect.fn("GithubReferences.readMaterial")(
        function* ({ orgId, target }: ReadGithubMaterialOptions) {
          const validated = yield* Schema.decodeUnknown(GithubReferenceTarget)(target).pipe(
            Effect.catchTag("ParseError", () =>
              Effect.fail(
                new ExternalReferenceInvalidTarget({ message: "Invalid GitHub reference" }),
              ),
            ),
          );

          const { accessToken } = yield* readCredential(orgId);
          const client = githubReferenceClient(http, accessToken);

          return yield* readGithubMaterial({ client, target: validated }).pipe(
            provideGithubReferenceClient(client),
          );
        },
        Effect.timeout(MATERIAL_BUDGET),
        Effect.catchTags(githubReadErrors),
      ),
      search: Effect.fn("GithubReferences.search")(
        function* ({ filter, memberId, orgId, query, repositories }: SearchGithubOptions) {
          const term = yield* Schema.decodeUnknown(GithubSearchQuery)(query).pipe(
            Effect.catchTag("ParseError", () =>
              Effect.fail(new ExternalReferenceInvalidTarget({ message: "Invalid GitHub search" })),
            ),
          );

          const { accessToken, accountLogin } = yield* readCredential(orgId);
          const client = githubReferenceClient(http, accessToken);
          const linked = new Set(
            repositories.map((repository) => repository.fullName.toLowerCase()),
          );
          const scope = githubSearchScope({
            accountLogin,
            repositoryFullNames: repositories.map((repository) => repository.fullName),
          });
          const matched = githubSearchWants(filter, "repositories")
            ? githubRepositoryMatches({ repositories, term })
            : EMPTY_SEARCH_LEAF;

          if (term.length === 0 || scope === null) {
            return {
              repositories: matched.items,
              issues: [],
              pullRequests: [],
              code: { items: [], unavailable: null },
              truncated: matched.truncated,
            } satisfies GithubSearchResults;
          }

          const personal = yield* githubSearchWants(filter, "code")
            ? readGithubPersonalCredential({ db, memberId }).pipe(
                Effect.provideService(AppSecretsEncryption, secrets),
              )
            : Effect.succeed(Option.none<string>());
          const codeClient = Option.match(personal, {
            onNone: () => client,
            onSome: (token) => githubReferenceClient(http, token),
          });
          const answered = yield* Effect.all(
            {
              issues: githubSearchWants(filter, "issues")
                ? readGithubIssueSearch({ client, linked, query: `${term} ${scope} is:issue` })
                : Effect.succeed(EMPTY_SEARCH_LEAF),
              pullRequests: githubSearchWants(filter, "pull_requests")
                ? readGithubPullRequestSearch({
                    client,
                    linked,
                    query: `${term} ${scope} is:pr`,
                  })
                : Effect.succeed(EMPTY_SEARCH_LEAF),
              code: githubSearchWants(filter, "code")
                ? readGithubCodeSearch({
                    client: codeClient,
                    linked,
                    query: `${term} ${scope}`,
                  }).pipe(
                    Effect.map((result) => ({ ...result, unavailable: null })),
                    Effect.catchTag("ExternalReferenceNotFound", () =>
                      Effect.succeed({
                        items: [],
                        truncated: false,
                        unavailable: Option.isNone(personal)
                          ? ("personal_connection_required" as const)
                          : null,
                      }),
                    ),
                  )
                : Effect.succeed({ ...EMPTY_SEARCH_LEAF, unavailable: null }),
            },
            { concurrency: "unbounded" },
          ).pipe(provideGithubReferenceClient(client));

          return {
            repositories: matched.items,
            issues: answered.issues.items,
            pullRequests: answered.pullRequests.items,
            code: { items: answered.code.items, unavailable: answered.code.unavailable },
            truncated:
              matched.truncated ||
              answered.issues.truncated ||
              answered.pullRequests.truncated ||
              answered.code.truncated,
          } satisfies GithubSearchResults;
        },
        Effect.timeout("10 seconds"),
        Effect.catchTags(githubReadErrors),
      ),
    };
  }),
}) {}
