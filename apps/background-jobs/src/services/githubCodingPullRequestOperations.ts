import type { RepositorySummary } from "#ai/tools/coding/schemas";
import type { RepositoryTargetOptions } from "./githubCodingTypes";
import { HttpClient } from "@effect/platform";
import { Effect, type Option } from "effect";
import { assertBranchWritable } from "./githubCodingBranches";
import { accessRepository } from "./githubCodingInstallation";
import { closeGithubPullRequest } from "./githubCodingPullRequestClose";
import { markGithubPullRequestReady } from "./githubCodingPullRequestReady";
import { readGithubPullRequest } from "./githubCodingPullRequestStatus";
import { submitGithubDraft } from "./githubCodingPullRequests";

interface SubmitDraftPullRequestOptions {
  readonly orgId: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly pullRequestNumber: number | null;
  readonly publishedHeadSha: string;
  readonly handed?: boolean;
  readonly base?: string;
  readonly updateContent?: boolean;
}

export const submitDraftPullRequest = Effect.fn("githubCoding.submitDraftPullRequest")(function* (
  options: SubmitDraftPullRequestOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository({
    orgId: options.orgId,
    repositoryId: options.repository.repositoryId,
  });

  yield* assertBranchWritable({
    repository: access.repository,
    branch: options.branch,
    handed: options.handed,
  });

  return yield* submitGithubDraft({
    client,
    accessToken: access.accessToken,
    repository: access.repository,
    branch: options.branch,
    title: options.title,
    body: options.body,
    pullRequestNumber: options.pullRequestNumber,
    publishedHeadSha: options.publishedHeadSha,
    base: options.base,
    updateContent: options.updateContent,
  });
});

interface PullRequestTargetOptions extends RepositoryTargetOptions {
  readonly pullRequestNumber: number;
}

export const readPullRequest = Effect.fn("githubCoding.readPullRequest")(function* (
  options: PullRequestTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);

  return yield* readGithubPullRequest({
    client,
    accessToken: access.accessToken,
    repository: access.repository,
    pullRequestNumber: options.pullRequestNumber,
  });
});

export const markPullRequestReady = Effect.fn("githubCoding.markPullRequestReady")(function* (
  options: PullRequestTargetOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);

  return yield* markGithubPullRequestReady({
    ...access,
    client,
    pullRequestNumber: options.pullRequestNumber,
  });
});

interface ClosePullRequestOptions extends PullRequestTargetOptions {
  readonly comment: Option.Option<string>;
}

export const closePullRequest = Effect.fn("githubCoding.closePullRequest")(function* (
  options: ClosePullRequestOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const access = yield* accessRepository(options);

  return yield* closeGithubPullRequest({
    ...access,
    client,
    pullRequestNumber: options.pullRequestNumber,
    comment: options.comment,
  });
});
