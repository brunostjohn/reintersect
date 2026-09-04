import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Schema } from "effect";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { wrapRequestEffectErrors } from "#services/integrations/adapters/utils";

const GITHUB_API_VERSION = "2022-11-28";
const INSTALLATION_REPOSITORIES_PAGE_SIZE = 100;
const INSTALLATION_REPOSITORIES_CONCURRENCY = 4;

const InstallationRepositoriesSchema = Schema.Struct({
  total_count: Schema.Number,
  repositories: Schema.Array(
    Schema.Struct({
      id: Schema.Number,
      name: Schema.String,
      full_name: Schema.String,
      private: Schema.Boolean,
      default_branch: Schema.String,
      clone_url: Schema.String,
      owner: Schema.Struct({ login: Schema.String }),
    }),
  ),
});

export interface GithubInstallationRepository {
  readonly id: number;
  readonly name: string;
  readonly owner: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly private: boolean;
}

const installationHeaders = (installationToken: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${installationToken}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const readRepositoryPage = Effect.fn("workspaceIntegrations.githubApp.readRepositoryPage")(
  function* (options: { readonly installationToken: string; readonly page: number }) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get(
      `${GITHUB_API_BASE}/installation/repositories?per_page=${INSTALLATION_REPOSITORIES_PAGE_SIZE}&page=${options.page}`,
    ).pipe(HttpClientRequest.setHeaders(installationHeaders(options.installationToken)));

    return yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.filterStatusOk),
        Effect.andThen(HttpClientResponse.schemaBodyJson(InstallationRepositoriesSchema)),
        wrapRequestEffectErrors,
      );
  },
);

export const listInstallationRepositories = Effect.fn(
  "workspaceIntegrations.githubApp.listInstallationRepositories",
)(function* (options: { readonly installationToken: string }) {
  const firstPage = yield* readRepositoryPage({
    installationToken: options.installationToken,
    page: 1,
  });
  const pageCount = Math.ceil(firstPage.total_count / INSTALLATION_REPOSITORIES_PAGE_SIZE);
  const remainingPages = yield* Effect.forEach(
    pageCount <= 1 ? [] : Array.range(2, pageCount),
    (page) => readRepositoryPage({ installationToken: options.installationToken, page }),
    { concurrency: INSTALLATION_REPOSITORIES_CONCURRENCY },
  );

  return Array.map(
    [firstPage, ...remainingPages].flatMap((page) => page.repositories),
    (repository): GithubInstallationRepository => ({
      id: repository.id,
      name: repository.name,
      owner: repository.owner.login,
      fullName: repository.full_name,
      defaultBranch: repository.default_branch,
      private: repository.private,
    }),
  );
});
