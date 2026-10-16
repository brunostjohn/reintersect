import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { GithubCoding } from "@reintersect/background-jobs";
import { Array, Duration, Effect, Option, pipe, Schema } from "effect";

const GITHUB_REPOSITORIES_URL = "https://api.github.com/repos";
const GITHUB_API_VERSION = "2022-11-28";
const PUBLIC_LOOKUP_TIMEOUT = Duration.seconds(5);

const PublicRepositorySchema = Schema.Struct({
  id: Schema.Number,
  full_name: Schema.String,
  default_branch: Schema.String,
});

export interface ResolveGithubRepositoryOptions {
  readonly orgId: string;
  readonly repository: string;
}

const fromWorkspace = Effect.fn("apps.githubRepositoryFromWorkspace")(function* ({
  orgId,
  repository,
}: ResolveGithubRepositoryOptions) {
  const githubCoding = yield* GithubCoding;

  const repositories = yield* githubCoding.listRepositoriesCached(orgId).pipe(Effect.option);

  return pipe(
    repositories,
    Option.flatMap(
      Array.findFirst((candidate) => candidate.fullName.toLowerCase() === repository.toLowerCase()),
    ),
    Option.map((found) => ({
      repositoryId: found.repositoryId,
      repository: found.fullName,
      defaultBranch: found.defaultBranch,
      source: "workspace" as const,
    })),
  );
});

const fromPublicGithub = Effect.fn("apps.githubRepositoryFromPublic")(function* (
  repository: string,
) {
  const client = yield* HttpClient.HttpClient;

  return yield* client
    .execute(
      HttpClientRequest.get(`${GITHUB_REPOSITORIES_URL}/${repository}`).pipe(
        HttpClientRequest.setHeaders({
          accept: "application/vnd.github+json",
          "user-agent": "Reintersect",
          "x-github-api-version": GITHUB_API_VERSION,
        }),
      ),
    )
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(PublicRepositorySchema)),
      Effect.timeout(PUBLIC_LOOKUP_TIMEOUT),
      Effect.map(({ id, full_name, default_branch }) => ({
        repositoryId: `${id}`,
        repository: full_name,
        defaultBranch: default_branch,
        source: "public" as const,
      })),
      Effect.tapError((error) =>
        Effect.logInfo("Public GitHub repository lookup failed", { repository, cause: error }),
      ),
      Effect.option,
    );
});

export const resolveGithubRepository = Effect.fn("apps.resolveGithubRepository")(
  (options: ResolveGithubRepositoryOptions) =>
    fromWorkspace(options).pipe(
      Effect.flatten,
      Effect.orElse(() => Effect.flatten(fromPublicGithub(options.repository))),
      Effect.option,
    ),
);
