import type { WorkspaceFreshnessOutcome } from "@reintersect/effect/services";
import type { GithubInstallationPermission } from "@reintersect/effect/services/githubApp";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import type { SandboxGithubCredential } from "./codingWorkspaceTypes";
import type { RepositoryTargetOptions } from "./githubCodingTypes";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { readWorkspaceIntegration, WorkspaceIntegrations } from "@reintersect/effect/services";
import { mintInstallationToken } from "@reintersect/effect/services/githubApp";
import { Array, Effect, Either, Match, Option, Schema } from "effect";
import {
  CodingGithubUnavailableError,
  CodingRepositoryNotFoundError,
} from "#ai/tools/coding/errors";
import { recordGithubAdapterAuthFailure } from "#memory/connectorAuthHealth";
import { configuredGithubAppBotIdentity } from "./githubCodingPullRequests";
import { GITHUB_API_BASE, githubFailure, githubUnavailable, headers } from "./githubCodingRequests";

const RepositorySchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  full_name: Schema.String,
  private: Schema.Boolean,
  default_branch: Schema.String,
  clone_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String }),
});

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

const FALLBACK_DEFAULT_BRANCH = "main";
const GITHUB_NOT_CONNECTED_OPERATION = "look up this workspace's GitHub connection";
const REFRESH_CONNECTION_OPERATION = "refresh this workspace's GitHub connection";
const NO_REPOSITORY_ACCESS = "Reintersect doesn't have access to this repository on GitHub.";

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

const notConnected = (message: string) =>
  new CodingGithubUnavailableError({
    operation: GITHUB_NOT_CONNECTED_OPERATION,
    code: "GITHUB_NOT_CONNECTED",
    message,
  });

export const installation = Effect.fn("githubCoding.installation")(function* (orgId: string) {
  const integrations = yield* WorkspaceIntegrations;

  const outcomes = yield* integrations.ensureFreshForOrg({ orgId, providers: ["Github"] });
  const refused = Array.findFirst(outcomes, ({ outcome }) => Either.getLeft(outcome));
  if (Option.isSome(refused)) {
    yield* recordRefusedRefresh({ error: refused.value, organizationId: orgId });

    return yield* githubUnavailable(
      REFRESH_CONNECTION_OPERATION,
      Option.some(refusedRefreshRejection(refused.value)),
    );
  }

  const integration = yield* readWorkspaceIntegration({ orgId, provider: "Github" }).pipe(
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

interface SandboxCredentialOptions {
  readonly orgId: string;
  readonly repositoryIds: ReadonlyArray<string>;
}

export const sandboxCredential = Effect.fn("githubCoding.sandboxCredential")(
  function* (options: SandboxCredentialOptions) {
    const { installationId } = yield* installation(options.orgId);

    const repositoryIds = yield* Schema.decodeUnknown(Schema.Array(Schema.NumberFromString))(
      options.repositoryIds,
    ).pipe(Effect.orDie);
    const minted = yield* Effect.if(Array.isEmptyReadonlyArray(repositoryIds), {
      onTrue: () =>
        mintInstallationToken(installationId, { permissions: SANDBOX_GITHUB_READ_PERMISSIONS }),
      onFalse: () =>
        mintInstallationToken(installationId, {
          permissions: SANDBOX_GITHUB_PERMISSIONS,
          repositoryIds,
        }),
    });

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
              recordGithubAdapterAuthFailure({ error, organizationId: options.orgId }),
            ),
            Effect.as(Option.none<SandboxGithubCredential>()),
          ),
      }),
    ),
);

export const accessRepository = Effect.fn("githubCoding.accessRepository")(function* (
  options: RepositoryTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const { accessToken, installationId } = yield* installation(options.orgId);
  const response = yield* client
    .execute(
      HttpClientRequest.get(
        `${GITHUB_API_BASE}/repositories/${encodeURIComponent(options.repositoryId)}`,
      ).pipe(HttpClientRequest.setHeaders(headers(accessToken))),
    )
    .pipe(githubFailure("open the repository"));
  if (response.status === 403 || response.status === 404) {
    return yield* new CodingRepositoryNotFoundError({
      repositoryId: options.repositoryId,
      message: NO_REPOSITORY_ACCESS,
    });
  }
  const repository = yield* HttpClientResponse.schemaBodyJson(RepositorySchema)(response).pipe(
    githubFailure("open the repository"),
  );
  if (String(repository.id) !== options.repositoryId) {
    return yield* new CodingRepositoryNotFoundError({
      repositoryId: options.repositoryId,
      message: NO_REPOSITORY_ACCESS,
    });
  }

  return {
    repository: {
      repositoryId: String(repository.id),
      owner: repository.owner.login,
      name: repository.name,
      fullName: repository.full_name,
      defaultBranch:
        repository.default_branch === "" ? FALLBACK_DEFAULT_BRANCH : repository.default_branch,
      private: repository.private,
    } satisfies RepositorySummary,
    accessToken,
    installationId,
  };
});

export const agentIdentity = Effect.fn("githubCoding.agentIdentity")(function* (orgId: string) {
  const client = yield* HttpClient.HttpClient;

  const { accessToken } = yield* installation(orgId);
  const bot = yield* configuredGithubAppBotIdentity({ client, accessToken });

  return {
    name: "Reintersect Agent",
    email: `${bot.id}+${bot.login}@users.noreply.github.com`,
  };
});
