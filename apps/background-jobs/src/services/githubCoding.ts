import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { readWorkspaceIntegration, WorkspaceIntegrations } from "@reintersect/effect/services";
import { listInstallationRepositories } from "@reintersect/effect/services/githubRepositories";
import { Array, Effect, Option, Schema } from "effect";
import {
  CodingBranchRejectedError,
  CodingGithubUnavailableError,
  CodingProtectedBranchError,
  CodingRepositoryNotFoundError,
} from "#ai/tools/coding/errors";
import { type GithubPublishBranchOptions, publishGitData } from "./githubCodingGitData";
import {
  configuredGithubAppBotIdentity,
  readGithubPullRequest,
  submitGithubDraft,
} from "./githubCodingPullRequests";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";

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

const headers = (accessToken: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${accessToken}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const githubFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("A GitHub coding operation failed", cause).pipe(
          Effect.annotateLogs({ operation }),
        ),
      ),
      Effect.mapError(
        () =>
          new CodingGithubUnavailableError({
            operation,
            message: `GitHub couldn't ${operation}.`,
          }),
      ),
    );

const executeJson = Effect.fn("githubCoding.executeJson")(function* <A, I, R>(options: {
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  const client = yield* HttpClient.HttpClient;

  return yield* client
    .execute(options.request)
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.andThen(HttpClientResponse.schemaBodyJson(options.schema)),
      githubFailure(options.operation),
    );
});

interface PullRequestOptions {
  readonly orgId: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly pullRequestNumber: number | null;
}

export class GithubCoding extends Effect.Service<GithubCoding>()(
  "@reintersect/background-jobs/GithubCoding",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const integrations = yield* WorkspaceIntegrations;
      const client = yield* HttpClient.HttpClient;

      const services = {
        db,
        integrations,
        client,
      };

      const installation = Effect.fn("githubCoding.installation")(function* (orgId: string) {
        yield* services.integrations.ensureFreshForOrg({ orgId });

        const integration = yield* readWorkspaceIntegration({ orgId, provider: "Github" }).pipe(
          Effect.provideService(PrismaService, services.db),
          githubFailure("look up this workspace's GitHub connection"),
        );

        return yield* Option.match(integration, {
          onNone: () =>
            Effect.fail(
              new CodingGithubUnavailableError({
                operation: "look up this workspace's GitHub connection",
                message: "Connect GitHub to this workspace before working with repositories.",
              }),
            ),
          onSome: ({ githubProviderSpecifics, status }) =>
            githubProviderSpecifics === null || status !== "Active"
              ? Effect.fail(
                  new CodingGithubUnavailableError({
                    operation: "look up this workspace's GitHub connection",
                    message: "This workspace's GitHub connection isn't active.",
                  }),
                )
              : Effect.succeed(githubProviderSpecifics),
        });
      });

      const listRepositories = Effect.fn("githubCoding.listRepositories")(function* (
        orgId: string,
      ) {
        const { accessToken } = yield* installation(orgId);

        const repositories = yield* listInstallationRepositories({
          installationToken: accessToken,
        }).pipe(
          Effect.provideService(HttpClient.HttpClient, services.client),
          githubFailure("list the repositories it can access"),
        );

        return Array.map(
          repositories,
          (repository): RepositorySummary => ({
            repositoryId: String(repository.id),
            owner: repository.owner,
            name: repository.name,
            fullName: repository.fullName,
            defaultBranch: repository.defaultBranch,
            private: repository.private,
          }),
        );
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

      const assertBranchWritable = Effect.fn("githubCoding.assertBranchWritable")(
        function* (options: { readonly repository: RepositorySummary; readonly branch: string }) {
          if (options.branch === options.repository.defaultBranch) {
            return yield* new CodingProtectedBranchError({
              branch: options.branch,
              repository: options.repository.fullName,
              message: "The default branch can only receive changes through a pull request.",
            });
          }

          if (!/^reintersect\/[a-z0-9]+(?:-[a-z0-9]+){2,6}(?:-\d+)?$/.test(options.branch)) {
            return yield* new CodingBranchRejectedError({
              branch: options.branch,
              message:
                "Branch names must start with reintersect/ and use three to seven lowercase words joined by hyphens, like reintersect/add-search-filters.",
            });
          }
        },
      );

      const assertBranchUnprotected = Effect.fn("githubCoding.assertBranchUnprotected")(
        function* (options: {
          readonly accessToken: string;
          readonly repository: RepositorySummary;
          readonly branch: string;
        }) {
          const rules = yield* executeJson({
            request: HttpClientRequest.get(
              `${GITHUB_API_BASE}/repos/${options.repository.fullName}/rules/branches/${encodeURIComponent(options.branch)}?per_page=100`,
            ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
            schema: Schema.Array(Schema.Struct({ type: Schema.String })),
            operation: "check the branch protection rules",
          }).pipe(Effect.provideService(HttpClient.HttpClient, services.client));
          if (rules.length > 0) {
            return yield* new CodingProtectedBranchError({
              branch: options.branch,
              repository: options.repository.fullName,
              message: "A GitHub ruleset protects this branch.",
            });
          }
        },
      );

      const inspectDefaultBranch = Effect.fn("githubCoding.inspectDefaultBranch")(
        function* (options: { readonly orgId: string; readonly repositoryId: string }) {
          const access = yield* accessRepository(options);
          const repositoryPath = `${GITHUB_API_BASE}/repos/${access.repository.fullName}`;
          const branch = yield* executeJson({
            request: HttpClientRequest.get(
              `${repositoryPath}/branches/${encodeURIComponent(access.repository.defaultBranch)}`,
            ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
            schema: BranchSchema,
            operation: "read the default branch",
          }).pipe(Effect.provideService(HttpClient.HttpClient, services.client));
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

      const selectConfigurationBranch = Effect.fn("githubCoding.selectConfigurationBranch")(
        function* (options: {
          readonly orgId: string;
          readonly repositoryId: string;
          readonly excludedBranches?: ReadonlyArray<string>;
        }) {
          const access = yield* accessRepository(options);
          const excluded = new Set(options.excludedBranches ?? []);
          const base = "reintersect/configure-agent-workspace";
          const candidates = [
            base,
            ...globalThis.Array.from({ length: 99 }, (_, index) => `${base}-${index + 2}`),
          ];

          for (const candidate of candidates) {
            if (excluded.has(candidate)) continue;
            const reference = yield* services.client
              .execute(
                HttpClientRequest.get(
                  `${GITHUB_API_BASE}/repos/${access.repository.fullName}/git/ref/heads/${encodeURIComponent(candidate)}`,
                ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
              )
              .pipe(githubFailure("check which branch names are free"));
            if (reference.status === 404) return candidate;
            if (reference.status !== 200) {
              return yield* new CodingGithubUnavailableError({
                operation: "check which branch names are free",
                message: "GitHub couldn't check which branch names are free.",
              });
            }
          }

          return yield* new CodingBranchRejectedError({
            branch: base,
            message: "Every available setup branch name is already taken in this repository.",
          });
        },
      );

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
        listRepositories,
        accessRepository,
        assertBranchWritable,
        inspectDefaultBranch,
        selectConfigurationBranch,
        publishBranch,
        readPullRequest,
        submitDraftPullRequest,
        agentIdentity,
      };
    }),
  },
) {}
