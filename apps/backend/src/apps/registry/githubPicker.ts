import type {
  ListAppGithubRepositoriesPayload,
  ListAppGithubTrustScopesPayload,
} from "./githubSchemas";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { GithubCoding } from "@reintersect/background-jobs";
import { githubAppInstallationsUrl } from "@reintersect/effect/services/githubApp";
import { Array, Duration, Effect, Option, Order, pipe, Schema } from "effect";
import { isWorkspaceManager, loadManagedApp } from "./access";
import { AppGithubRepositoryNotFoundError, AppGithubUnavailableError } from "./errors";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const GITHUB_AVATAR_BASE = "https://avatars.githubusercontent.com";
const GITHUB_PAGE_SIZE = 100;
const GITHUB_LOOKUP_TIMEOUT = Duration.seconds(8);

const BranchesSchema = Schema.Array(Schema.Struct({ name: Schema.String }));

const EnvironmentsSchema = Schema.Struct({
  environments: Schema.Array(Schema.Struct({ name: Schema.String })),
});

const byFullName = Order.mapInput(Order.string, (repository: { readonly fullName: string }) =>
  repository.fullName.toLowerCase(),
);

const githubUnavailable = () => Effect.fail(new AppGithubUnavailableError());

interface ReadGithubOptions<A, I> {
  readonly accessToken: string;
  readonly path: string;
  readonly schema: Schema.Schema<A, I>;
}

const readGithub = Effect.fn("apps.readGithub")(function* <A, I>({
  accessToken,
  path,
  schema,
}: ReadGithubOptions<A, I>) {
  const client = yield* HttpClient.HttpClient;

  return yield* client
    .execute(
      HttpClientRequest.get(`${GITHUB_API_BASE}${path}`).pipe(
        HttpClientRequest.setHeaders({
          accept: "application/vnd.github+json",
          authorization: `Bearer ${accessToken}`,
          "user-agent": "Reintersect",
          "x-github-api-version": GITHUB_API_VERSION,
        }),
      ),
    )
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
      Effect.timeout(GITHUB_LOOKUP_TIMEOUT),
    );
});

export const listAppGithubRepositories = Effect.fn("apps.listGithubRepositories")(function* ({
  appId,
  refresh,
}: typeof ListAppGithubRepositoriesPayload.Type) {
  const githubCoding = yield* GithubCoding;

  const { current } = yield* loadManagedApp({ appId });
  const accessUrl = yield* Effect.option(githubAppInstallationsUrl);

  return yield* Effect.if(refresh === true, {
    onTrue: () => githubCoding.listRepositories(current.org.id),
    onFalse: () => githubCoding.listRepositoriesCached(current.org.id),
  }).pipe(
    Effect.map((repositories) => ({
      _tag: "Connected" as const,
      accessUrl: Option.getOrNull(accessUrl),
      repositories: pipe(
        repositories,
        Array.sort(byFullName),
        Array.map((repository) => ({
          repositoryId: repository.repositoryId,
          owner: repository.owner,
          ownerAvatarUrl: `${GITHUB_AVATAR_BASE}/${encodeURIComponent(repository.owner)}?s=64`,
          name: repository.name,
          fullName: repository.fullName,
          defaultBranch: repository.defaultBranch,
          private: repository.private,
        })),
      ),
    })),
    Effect.catchTag("CodingGithubUnavailableError", ({ code }) =>
      code === "GITHUB_NOT_CONNECTED"
        ? Effect.succeed({
            _tag: "NotConnected" as const,
            canConnect: isWorkspaceManager(current.member),
          })
        : githubUnavailable(),
    ),
  );
});

export const listAppGithubTrustScopes = Effect.fn("apps.listGithubTrustScopes")(function* ({
  appId,
  repository,
}: typeof ListAppGithubTrustScopesPayload.Type) {
  const githubCoding = yield* GithubCoding;

  const { current } = yield* loadManagedApp({ appId });
  const listed = yield* githubCoding
    .listRepositoriesCached(current.org.id)
    .pipe(Effect.catchTag("CodingGithubUnavailableError", githubUnavailable));
  const found = yield* Option.match(
    Array.findFirst(
      listed,
      (candidate) => candidate.fullName.toLowerCase() === repository.toLowerCase(),
    ),
    {
      onNone: () => Effect.fail(new AppGithubRepositoryNotFoundError({ repository })),
      onSome: Effect.succeed,
    },
  );
  const access = yield* githubCoding
    .accessRepository({ orgId: current.org.id, repositoryId: found.repositoryId })
    .pipe(
      Effect.catchTags({
        CodingRepositoryNotFoundError: () =>
          Effect.fail(new AppGithubRepositoryNotFoundError({ repository })),
        CodingGithubUnavailableError: githubUnavailable,
      }),
    );
  const repositoryPath = `/repos/${access.repository.fullName}`;

  const listing = yield* Effect.all(
    {
      branches: readGithub({
        accessToken: access.accessToken,
        path: `${repositoryPath}/branches?per_page=${GITHUB_PAGE_SIZE}`,
        schema: BranchesSchema,
      }).pipe(
        Effect.tapError(({ _tag }) =>
          Effect.logWarning("Could not list GitHub branches", { repository, error: _tag }),
        ),
        Effect.mapError(() => new AppGithubUnavailableError()),
      ),
      environments: readGithub({
        accessToken: access.accessToken,
        path: `${repositoryPath}/environments?per_page=${GITHUB_PAGE_SIZE}`,
        schema: EnvironmentsSchema,
      }).pipe(
        Effect.map(({ environments }) => environments),
        Effect.tapError(({ _tag }) =>
          Effect.logInfo("GitHub environments are unavailable", { repository, error: _tag }),
        ),
        Effect.orElseSucceed(() => []),
      ),
    },
    { concurrency: 2 },
  );

  return {
    defaultBranch: access.repository.defaultBranch,
    branches: Array.map(listing.branches, ({ name }) => name),
    environments: Array.map(listing.environments, ({ name }) => name),
  };
});
