import type { PullRequestClosedResult, PullRequestReadyResult } from "#ai/tools/coding/schemas";
import type { RepositoryOptions } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { markRepositoryTouched, repository } from "./codingWorkspaceRepositoryResolution";

const lifecycleAnalytics = Effect.gen(function* () {
  const analytics = yield* AnalyticsService;
  const { memberId, orgId, userId } = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;

  return { session: analytics.forSubject({ memberId, orgId, userId }), conversationId };
});

const ignoreAnalyticsFailure = Effect.catchAllCause((cause) =>
  Effect.logWarning("Failed to record analytics for a pull request change", { cause }),
);

interface PullRequestEventOptions {
  readonly repositoryId: string;
  readonly pullRequestNumber: number;
}

interface CaptureMarkedReadyOptions extends PullRequestEventOptions {
  readonly alreadyReady: boolean;
}

const captureMarkedReady = Effect.fn("codingWorkspace.captureMarkedReady")(function* (
  options: CaptureMarkedReadyOptions,
) {
  const { session, conversationId } = yield* lifecycleAnalytics;

  yield* session.capture("agent_coding_pull_request_marked_ready", {
    conversation_id: conversationId,
    repository_id: options.repositoryId,
    pull_request_number: options.pullRequestNumber,
    already_ready: options.alreadyReady,
  });
}, ignoreAnalyticsFailure);

interface CaptureClosedOptions extends PullRequestEventOptions {
  readonly alreadyClosed: boolean;
  readonly withComment: boolean;
}

const captureClosed = Effect.fn("codingWorkspace.captureClosed")(function* (
  options: CaptureClosedOptions,
) {
  const { session, conversationId } = yield* lifecycleAnalytics;

  yield* session.capture("agent_coding_pull_request_closed", {
    conversation_id: conversationId,
    repository_id: options.repositoryId,
    pull_request_number: options.pullRequestNumber,
    already_closed: options.alreadyClosed,
    with_comment: options.withComment,
  });
}, ignoreAnalyticsFailure);

const ownPullRequest = Effect.fn("codingWorkspace.ownPullRequest")(function* (
  options: RepositoryOptions,
) {
  const opened = yield* repository(options);
  if (opened.repo.pullRequestNumber === null) {
    return yield* new CodingActionableError({
      code: "NO_PULL_REQUEST",
      message: "This task has no pull request of its own yet.",
      suggestedRecovery:
        "Only the pull request this conversation opened or continued can be changed. Submit the work with SubmitDraftPullRequest first.",
    });
  }

  return { ...opened, pullRequestNumber: opened.repo.pullRequestNumber };
});

export const markPullRequestReady = Effect.fn("codingWorkspace.markPullRequestReady")(function* (
  options: RepositoryOptions,
) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const opened = yield* ownPullRequest(options);
  const ready = yield* github.markPullRequestReady({
    orgId,
    repositoryId: opened.repo.githubRepositoryId,
    pullRequestNumber: opened.pullRequestNumber,
  });

  yield* db.memberAgentConversationCodingRepository.update({
    where: { id: opened.repo.id },
    data: { pullRequestState: "open", pullRequestUrl: ready.url },
  });
  yield* captureMarkedReady({
    repositoryId: opened.repo.githubRepositoryId,
    pullRequestNumber: ready.number,
    alreadyReady: ready.alreadyReady,
  });
  yield* markRepositoryTouched(opened.repo.githubRepositoryId);

  return {
    repository: `${opened.repo.owner}/${opened.repo.name}`,
    number: ready.number,
    url: ready.url,
    branch: ready.branch,
    draft: false,
    alreadyReady: ready.alreadyReady,
  } satisfies PullRequestReadyResult;
});

interface ClosePullRequestOptions extends RepositoryOptions {
  readonly comment?: string;
}

export const closePullRequest = Effect.fn("codingWorkspace.closePullRequest")(function* (
  options: ClosePullRequestOptions,
) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;
  const { orgId } = yield* CurrentUser;

  const opened = yield* ownPullRequest(options);
  const comment = Option.fromNullable(options.comment);
  const closed = yield* github.closePullRequest({
    orgId,
    repositoryId: opened.repo.githubRepositoryId,
    pullRequestNumber: opened.pullRequestNumber,
    comment,
  });

  yield* db.memberAgentConversationCodingRepository.update({
    where: { id: opened.repo.id },
    data: { pullRequestState: closed.state, pullRequestUrl: closed.url },
  });
  yield* captureClosed({
    repositoryId: opened.repo.githubRepositoryId,
    pullRequestNumber: closed.number,
    alreadyClosed: closed.alreadyClosed,
    withComment: Option.isSome(comment) && !closed.alreadyClosed,
  });
  yield* markRepositoryTouched(opened.repo.githubRepositoryId);

  return {
    repository: `${opened.repo.owner}/${opened.repo.name}`,
    number: closed.number,
    url: closed.url,
    branch: closed.branch,
    state: closed.state,
    alreadyClosed: closed.alreadyClosed,
  } satisfies PullRequestClosedResult;
});
