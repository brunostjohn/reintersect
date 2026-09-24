import type { WorkspaceFreshnessOutcome } from "@reintersect/effect/services";
import type { GithubInstallationPermission } from "@reintersect/effect/services/githubApp";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import type { SandboxGithubCredential } from "./codingWorkspaceTypes";
import { HttpClient, HttpClientRequest, HttpClientResponse, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  RedisClientService,
  readCodingRepositories,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
  writeCodingRepositories,
} from "@reintersect/effect/services";
import { mintInstallationToken } from "@reintersect/effect/services/githubApp";
import { Array, Effect, Either, Match, Option, Schema } from "effect";
import {
  CodingGithubUnavailableError,
  CodingRepositoryNotFoundError,
} from "#ai/tools/coding/errors";
import { recordGithubAdapterAuthFailure } from "#memory/connectorAuthHealth";
import {
  assertBranchUnprotected,
  assertBranchWritable,
  selectConfigurationBranch as selectFreeConfigurationBranch,
} from "./githubCodingBranches";
import { type GithubPublishBranchOptions, publishGitData } from "./githubCodingGitData";
import { readGithubPullRequest } from "./githubCodingPullRequestStatus";
import { configuredGithubAppBotIdentity, submitGithubDraft } from "./githubCodingPullRequests";
import { listAccessibleRepositories } from "./githubCodingRepositoryList";
import {
  executeJson,
  GITHUB_API_BASE,
  githubFailure,
  githubUnavailable,
  headers,
} from "./githubCodingRequests";

const RepositorySchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  full_name: Schema.String,
  private: Schema.Boolean,
  default_branch: Schema.String,
  clone_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String }),
});

const BranchSchema = Schema.Struct({ commit: Schema.Struct({ sha: Schema.String }) });

export const SANDBOX_GITHUB_PERMISSIONS: Readonly<Record<string, GithubInstallationPermission>> = {
  actions: "write",
  checks: "read",
  contents: "read",
  issues: "write",
  metadata: "read",
  pull_requests: "write",
  statuses: "read",
};

export const SANDBOX_GITHUB_READ_PERMISSIONS: Readonly<
  Record<string, GithubInstallationPermission>
> = {
  actions: "read",
  checks: "read",
  contents: "read",
  issues: "read",
  metadata: "read",
  pull_requests: "read",
  statuses: "read",
};

const GITHUB_NOT_CONNECTED_OPERATION = "look up this workspace's GitHub connection";
const REFRESH_CONNECTION_OPERATION = "refresh this workspace's GitHub connection";

type RefusedRefresh = Either.Either.Left<WorkspaceFreshnessOutcome["outcome"]>;

const refusedRefreshStatus = (error: RefusedRefresh) =>
  error._tag === "IntegrationAdapterError" &&
  error.cause._tag === "IntegrationFailedToExecuteRequestCause"
    ? error.cause.status
    : undefined;

const refusedRefreshRejection = (error: RefusedRefresh) =>
  Match.value(refusedRefreshStatus(error)).pipe(
    Match.when(401, () => "unauthorized" as const),
    Match.when(403, () => "forbidden" as const),
    Match.orElse(() => "unavailable" as const),
  );

interface RecordRefusedRefreshOptions {
  readonly error: RefusedRefresh;
  readonly organizationId: string;
}

const recordRefusedRefresh = ({ error, organizationId }: RecordRefusedRefreshOptions) =>
  error._tag === "IntegrationAdapterError"
    ? recordGithubAdapterAuthFailure({ error, organizationId }).pipe(Effect.asVoid)
    : Effect.void;

interface PullRequestOptions {
  readonly orgId: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly pullRequestNumber: number | null;
  readonly publishedHeadSha: string;
}

export class GithubCoding extends Effect.Service<GithubCoding>()(
  "@reintersect/background-jobs/GithubCoding",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const integrations = yield* WorkspaceIntegrations;
      const client = yield* HttpClient.HttpClient;
      const analytics = yield* AnalyticsService;
      const keyValueStore = yield* KeyValueStore.KeyValueStore;
      const redis = yield* RedisClientService;

      const services = {
        db,
        integrations,
        client,
        analytics,
      };
      const withCacheServices = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.provideService(KeyValueStore.KeyValueStore, keyValueStore),
          Effect.provideService(RedisClientService, redis),
        );

      const notConnected = (message: string) =>
        new CodingGithubUnavailableError({
          operation: GITHUB_NOT_CONNECTED_OPERATION,
          code: "GITHUB_NOT_CONNECTED",
          message,
        });

      const installation = Effect.fn("githubCoding.installation")(function* (orgId: string) {
        const outcomes = yield* services.integrations.ensureFreshForOrg({
          orgId,
          providers: ["Github"],
        });
        const refused = Array.findFirst(outcomes, ({ outcome }) => Either.getLeft(outcome));
        if (Option.isSome(refused)) {
          yield* recordRefusedRefresh({ error: refused.value, organizationId: orgId }).pipe(
            Effect.provideService(PrismaService, services.db),
            Effect.provideService(AnalyticsService, services.analytics),
          );

          return yield* githubUnavailable(
            REFRESH_CONNECTION_OPERATION,
            Option.some(refusedRefreshRejection(refused.value)),
          );
        }

        const integration = yield* readWorkspaceIntegration({ orgId, provider: "Github" }).pipe(
          Effect.provideService(PrismaService, services.db),
          githubFailure(GITHUB_NOT_CONNECTED_OPERATION),
        );

        return yield* Option.match(integration, {
          onNone: () =>
            Effect.fail(
              notConnected("Connect GitHub to this workspace before working with repositories."),
            ),
          onSome: ({ githubProviderSpecifics, status }) =>
            githubProviderSpecifics === null || status !== "Active"
              ? Effect.fail(notConnected("This workspace's GitHub connection isn't active."))
              : Effect.succeed(githubProviderSpecifics),
        });
      });

      const sandboxCredential = Effect.fn("githubCoding.sandboxCredential")(
        function* (options: {
          readonly orgId: string;
          readonly repositoryIds: ReadonlyArray<string>;
        }) {
          const { installationId } = yield* installation(options.orgId);

          const repositoryIds = yield* Schema.decodeUnknown(Schema.Array(Schema.NumberFromString))(
            options.repositoryIds,
          ).pipe(Effect.orDie);
          const minted = yield* Effect.if(Array.isEmptyReadonlyArray(repositoryIds), {
            onTrue: () =>
              mintInstallationToken(installationId, {
                permissions: SANDBOX_GITHUB_READ_PERMISSIONS,
              }),
            onFalse: () =>
              mintInstallationToken(installationId, {
                permissions: SANDBOX_GITHUB_PERMISSIONS,
                repositoryIds,
              }),
          }).pipe(Effect.provideService(HttpClient.HttpClient, services.client));

          return Option.some<SandboxGithubCredential>({
            accessToken: minted.accessToken,
            expiresAt: minted.expiresAt,
          });
        },
        (effect, options) =>
          effect.pipe(
            Effect.catchTags({
              CodingGithubUnavailableError: (error) =>
                Effect.logInfo("The sandbox GitHub credential is unavailable", {
                  operation: error.operation,
                  message: error.message,
                }).pipe(Effect.as(Option.none<SandboxGithubCredential>())),
              IntegrationAdapterError: (error) =>
                Effect.logWarning("Could not mint the sandbox GitHub credential", {
                  cause: error.cause._tag,
                  scoped: !Array.isEmptyReadonlyArray(options.repositoryIds),
                }).pipe(
                  Effect.andThen(
                    recordGithubAdapterAuthFailure({ error, organizationId: options.orgId }).pipe(
                      Effect.provideService(PrismaService, services.db),
                      Effect.provideService(AnalyticsService, services.analytics),
                    ),
                  ),
                  Effect.as(Option.none<SandboxGithubCredential>()),
                ),
            }),
          ),
      );

      const listRepositories = Effect.fn("githubCoding.listRepositories")(function* (
        orgId: string,
      ) {
        const { accessToken } = yield* installation(orgId);

        const repositories = yield* listAccessibleRepositories({
          accessToken,
          client: services.client,
        });

        yield* withCacheServices(writeCodingRepositories(orgId, repositories));

        return repositories;
      });

      const cachedRepositories = Effect.fn("githubCoding.cachedRepositories")(function* (
        orgId: string,
      ) {
        return yield* withCacheServices(readCodingRepositories(orgId)).pipe(
          Effect.tapError((error) =>
            Effect.logWarning("Failed to read cached coding repositories", error),
          ),
          Effect.orElseSucceed(() => Option.none<readonly RepositorySummary[]>()),
        );
      });

      const listRepositoriesCached = Effect.fn("githubCoding.listRepositoriesCached")(function* (
        orgId: string,
      ) {
        const cached = yield* cachedRepositories(orgId);

        return yield* Option.match(cached, {
          onNone: () => listRepositories(orgId),
          onSome: Effect.succeed,
        });
      });

      const accessRepository = Effect.fn("githubCoding.accessRepository")(function* (options: {
        readonly orgId: string;
        readonly repositoryId: string;
      }) {
        const { accessToken, installationId } = yield* installation(options.orgId);
        const response = yield* services.client
          .execute(
            HttpClientRequest.get(
              `${GITHUB_API_BASE}/repositories/${encodeURIComponent(options.repositoryId)}`,
            ).pipe(HttpClientRequest.setHeaders(headers(accessToken))),
          )
          .pipe(githubFailure("open the repository"));
        if (response.status === 403 || response.status === 404) {
          return yield* new CodingRepositoryNotFoundError({
            repositoryId: options.repositoryId,
            message: "Reintersect doesn't have access to this repository on GitHub.",
          });
        }
        const repository = yield* HttpClientResponse.schemaBodyJson(RepositorySchema)(
          response,
        ).pipe(githubFailure("open the repository"));
        if (String(repository.id) !== options.repositoryId) {
          return yield* new CodingRepositoryNotFoundError({
            repositoryId: options.repositoryId,
            message: "Reintersect doesn't have access to this repository on GitHub.",
          });
        }

        return {
          repository: {
            repositoryId: String(repository.id),
            owner: repository.owner.login,
            name: repository.name,
            fullName: repository.full_name,
            defaultBranch: repository.default_branch,
            private: repository.private,
          } satisfies RepositorySummary,
          accessToken,
          installationId,
        };
      });

      const inspectDefaultBranch = Effect.fn("githubCoding.inspectDefaultBranch")(
        function* (options: { readonly orgId: string; readonly repositoryId: string }) {
          const access = yield* accessRepository(options);
          const repositoryPath = `${GITHUB_API_BASE}/repos/${access.repository.fullName}`;
          const branch = yield* executeJson({
            client: services.client,
            request: HttpClientRequest.get(
              `${repositoryPath}/branches/${encodeURIComponent(access.repository.defaultBranch)}`,
            ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
            schema: BranchSchema,
            operation: "read the default branch",
          });
          const configuration = yield* services.client
            .execute(
              HttpClientRequest.get(
                `${repositoryPath}/contents/reintersect.toml?ref=${encodeURIComponent(branch.commit.sha)}`,
              ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
            )
            .pipe(githubFailure("check for reintersect.toml on the default branch"));
          if (configuration.status !== 200 && configuration.status !== 404) {
            return yield* new CodingGithubUnavailableError({
              operation: "check for reintersect.toml on the default branch",
              message: "GitHub couldn't check for reintersect.toml on the default branch.",
            });
          }

          return {
            repository: access.repository,
            accessToken: access.accessToken,
            baseSha: branch.commit.sha,
            configurationPresent: configuration.status === 200,
          };
        },
      );

      const selectConfigurationBranch = Effect.fn(function* (options: {
        readonly orgId: string;
        readonly repositoryId: string;
        readonly excludedBranches?: ReadonlyArray<string>;
      }) {
        const access = yield* accessRepository(options);

        return yield* selectFreeConfigurationBranch({
          client: services.client,
          access,
          excludedBranches: options.excludedBranches,
        });
      });

      const submitDraftPullRequest = Effect.fn("githubCoding.submitDraftPullRequest")(function* (
        options: PullRequestOptions,
      ) {
        const access = yield* accessRepository({
          orgId: options.orgId,
          repositoryId: options.repository.repositoryId,
        });

        yield* assertBranchWritable({
          repository: access.repository,
          branch: options.branch,
        });

        return yield* submitGithubDraft({
          client: services.client,
          accessToken: access.accessToken,
          repository: access.repository,
          branch: options.branch,
          title: options.title,
          body: options.body,
          pullRequestNumber: options.pullRequestNumber,
          publishedHeadSha: options.publishedHeadSha,
        });
      });

      const readPullRequest = Effect.fn("githubCoding.readPullRequest")(function* (options: {
        readonly orgId: string;
        readonly repositoryId: string;
        readonly pullRequestNumber: number;
      }) {
        const access = yield* accessRepository({
          orgId: options.orgId,
          repositoryId: options.repositoryId,
        });

        return yield* readGithubPullRequest({
          client: services.client,
          accessToken: access.accessToken,
          repository: access.repository,
          pullRequestNumber: options.pullRequestNumber,
        });
      });

      const agentIdentity = Effect.fn("githubCoding.agentIdentity")(function* (orgId: string) {
        const { accessToken } = yield* installation(orgId);
        const bot = yield* configuredGithubAppBotIdentity({
          client: services.client,
          accessToken,
        });

        return {
          name: "Reintersect Agent",
          email: `${bot.id}+${bot.login}@users.noreply.github.com`,
        };
      });

      const publishBranch = Effect.fn("githubCoding.publishBranch")(function* (
        options: GithubPublishBranchOptions,
      ) {
        const access = yield* accessRepository({
          orgId: options.orgId,
          repositoryId: options.repository.repositoryId,
        });

        yield* assertBranchWritable({
          repository: access.repository,
          branch: options.branch,
        });
        yield* assertBranchUnprotected({
          client: services.client,
          accessToken: access.accessToken,
          repository: access.repository,
          branch: options.branch,
        });

        return yield* publishGitData({
          client: services.client,
          accessToken: access.accessToken,
          repository: access.repository.fullName,
          branch: options.branch,
          baseSha: options.baseSha,
          publishedHeadSha: options.publishedHeadSha,
          commits: options.commits,
          preserveExistingCommitAttribution: options.preserveExistingCommitAttribution,
        });
      });

      return {
        cachedRepositories,
        listRepositories,
        listRepositoriesCached,
        accessRepository,
        assertBranchWritable,
        inspectDefaultBranch,
        selectConfigurationBranch,
        publishBranch,
        readPullRequest,
        submitDraftPullRequest,
        agentIdentity,
        sandboxCredential,
      };
    }),
  },
) {}
