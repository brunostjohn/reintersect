import type { IntegrationAdapterError } from "@reintersect/effect/errors";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClient } from "@effect/platform";
import { listInstallationRepositories } from "@reintersect/effect/services/githubRepositories";
import { Array, Effect, Option, Schedule, Schema } from "effect";
import { githubFailure } from "./githubCodingRequests";

const LIST_REPOSITORIES_RETRY = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const TransientStatus = Schema.Struct({ status: Schema.optional(Schema.Number) });

export const isTransientListFailure = (error: IntegrationAdapterError) => {
  if (error.cause._tag !== "IntegrationFailedToExecuteRequestCause") return false;

  const projected = Option.flatMap(
    error.cause.originalError,
    Schema.decodeUnknownOption(TransientStatus),
  );

  return Option.match(projected, {
    onNone: () => false,
    onSome: ({ status }) => status === undefined || status === 429 || status >= 500,
  });
};

interface ListAccessibleRepositoriesOptions {
  readonly accessToken: string;
  readonly client: HttpClient.HttpClient;
}

export const listAccessibleRepositories = Effect.fn("githubCoding.listAccessibleRepositories")(
  function* ({ accessToken, client }: ListAccessibleRepositoriesOptions) {
    const repositories = yield* listInstallationRepositories({
      installationToken: accessToken,
    }).pipe(
      Effect.retry({ schedule: LIST_REPOSITORIES_RETRY, while: isTransientListFailure }),
      Effect.provideService(HttpClient.HttpClient, client),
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
  },
);
