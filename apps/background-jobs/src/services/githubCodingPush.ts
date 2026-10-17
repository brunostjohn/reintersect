import type { HandedBranchTarget } from "./githubCodingBranches";
import type { GithubPublishBranchOptions } from "./githubCodingGitData";
import type { RepositoryTargetOptions } from "./githubCodingTypes";
import { HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Option, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import {
  assertBranchUnprotected,
  assertBranchWritable,
  baseBranchHead,
  readBranchHead,
  resolveHandedBranch,
  selectConfigurationBranch as selectFreeConfigurationBranch,
} from "./githubCodingBranches";
import { publishGitData } from "./githubCodingGitData";
import { accessRepository } from "./githubCodingInstallation";
import { executeJson, GITHUB_API_BASE, githubFailure, headers } from "./githubCodingRequests";

const CONFIGURATION_CHECK_OPERATION = "check for reintersect.toml on the default branch";

const BranchSchema = Schema.Struct({ commit: Schema.Struct({ sha: Schema.String }) });

export const inspectDefaultBranch = Effect.fn("githubCoding.inspectDefaultBranch")(function* (
  options: RepositoryTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);
  const repositoryPath = `${GITHUB_API_BASE}/repos/${access.repository.fullName}`;
  const branch = yield* executeJson({
    client,
    request: HttpClientRequest.get(
      `${repositoryPath}/branches/${encodeURIComponent(access.repository.defaultBranch)}`,
    ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
    schema: BranchSchema,
    operation: "read the default branch",
  });
  const configuration = yield* client
    .execute(
      HttpClientRequest.get(
        `${repositoryPath}/contents/reintersect.toml?ref=${encodeURIComponent(branch.commit.sha)}`,
      ).pipe(HttpClientRequest.setHeaders(headers(access.accessToken))),
    )
    .pipe(githubFailure(CONFIGURATION_CHECK_OPERATION));
  if (configuration.status !== 200 && configuration.status !== 404) {
    return yield* new CodingGithubUnavailableError({
      operation: CONFIGURATION_CHECK_OPERATION,
      message: "GitHub couldn't check for reintersect.toml on the default branch.",
    });
  }

  return {
    repository: access.repository,
    installationId: access.installationId,
    baseSha: branch.commit.sha,
    configurationPresent: configuration.status === 200,
  };
});

interface SelectConfigurationBranchOptions extends RepositoryTargetOptions {
  readonly excludedBranches?: ReadonlyArray<string>;
}

export const selectConfigurationBranch = Effect.fn("githubCoding.selectConfigurationBranch")(
  function* (options: SelectConfigurationBranchOptions) {
    const client = yield* HttpClient.HttpClient;

    const access = yield* accessRepository(options);

    return yield* selectFreeConfigurationBranch({
      client,
      access,
      excludedBranches: options.excludedBranches,
    });
  },
);

export const publishBranch = Effect.fn("githubCoding.publishBranch")(function* (
  options: GithubPublishBranchOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository({
    orgId: options.orgId,
    repositoryId: options.repository.repositoryId,
  });
  const request = { client, accessToken: access.accessToken, repository: access.repository };

  yield* assertBranchWritable({ repository: access.repository, branch: options.branch });
  yield* assertBranchUnprotected({ ...request, branch: options.branch });

  return yield* publishGitData({
    client,
    accessToken: access.accessToken,
    repository: access.repository.fullName,
    branch: options.branch,
    baseSha: options.baseSha,
    publishedHeadSha: options.publishedHeadSha,
    commits: options.commits,
    preserveExistingCommitAttribution: options.preserveExistingCommitAttribution,
  });
});

interface PushTargetOptions extends RepositoryTargetOptions {
  readonly branch: string;
  readonly handed: boolean;
  readonly base: Option.Option<string>;
}

export const pushTarget = Effect.fn("githubCoding.pushTarget")(function* (
  options: PushTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);
  const request = { ...access, client, branch: options.branch };

  yield* assertBranchWritable({ ...request, handed: options.handed });
  yield* assertBranchUnprotected(request);

  const baseHead = yield* Option.match(options.base, {
    onNone: () => Effect.succeedNone,
    onSome: (base) => baseBranchHead({ ...request, base }).pipe(Effect.asSome),
  });

  return {
    repository: access.repository,
    installationId: access.installationId,
    remoteHead: yield* readBranchHead(request),
    baseHead,
  };
});

export const initialPushTarget = Effect.fn("githubCoding.initialPushTarget")(function* (
  options: RepositoryTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);
  const request = { ...access, client, branch: access.repository.defaultBranch };

  yield* assertBranchUnprotected(request);

  return {
    repository: access.repository,
    installationId: access.installationId,
    remoteHead: yield* readBranchHead(request),
  };
});

interface HandedBranchOptions extends RepositoryTargetOptions {
  readonly target: HandedBranchTarget;
}

export const handedBranch = Effect.fn("githubCoding.handedBranch")(function* (
  options: HandedBranchOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);
  const handed = yield* resolveHandedBranch({ ...access, client, target: options.target });

  return { access, ...handed };
});
