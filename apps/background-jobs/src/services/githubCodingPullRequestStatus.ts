import type { PullRequestStatusResult, RepositorySummary } from "#ai/tools/coding/schemas";
import type { CheckState } from "./githubCodingPullRequestSchemas";
import { type HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Option } from "effect";
import {
  ANNOTATION_LIMIT,
  ANNOTATION_MESSAGE_CHAR_LIMIT,
  BODY_CHAR_LIMIT,
  CheckRunAnnotationsSchema,
  CheckRunsSchema,
  CombinedStatusSchema,
  checkRunState,
  clipText,
  commitStatusState,
  FAILING_CHECK_LIMIT,
  githubAuthor,
  LATEST_REVIEW_COMMENT_LIMIT,
  LATEST_REVIEW_LIMIT,
  PullRequestDetailSchema,
  pullRequestState,
  REVIEW_COMMENT_PAGE,
  ReviewCommentsSchema,
  ReviewsSchema,
} from "./githubCodingPullRequestSchemas";
import { executeJson, executeOptionalJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

export interface ReadGithubPullRequestOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly pullRequestNumber: number;
}

interface CheckRunAnnotationOptions {
  readonly client: HttpClient.HttpClient;
  readonly requestHeaders: Record<string, string>;
  readonly repositoryPath: string;
  readonly checkRunId: number;
}

const checkRunAnnotations = Effect.fn("githubCodingPullRequests.annotations")(function* (
  options: CheckRunAnnotationOptions,
) {
  const annotations = yield* executeOptionalJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${options.repositoryPath}/check-runs/${options.checkRunId}/annotations?per_page=${ANNOTATION_LIMIT}`,
    ).pipe(HttpClientRequest.setHeaders(options.requestHeaders)),
    schema: CheckRunAnnotationsSchema,
    operation: "read a failing check's annotations",
  });

  return Option.getOrElse(annotations, () => []).map((annotation) => ({
    path: annotation.path,
    startLine: annotation.start_line,
    endLine: annotation.end_line,
    level: annotation.annotation_level ?? "notice",
    message: clipText(annotation.message, ANNOTATION_MESSAGE_CHAR_LIMIT) ?? "",
  }));
});

export const readGithubPullRequest = Effect.fn("githubCodingPullRequests.read")(function* (
  options: ReadGithubPullRequestOptions,
) {
  const requestHeaders = headers(options.accessToken);
  const repositoryPath = `${GITHUB_API_BASE}/repos/${options.repository.fullName}`;
  const pullRequest = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(`${repositoryPath}/pulls/${options.pullRequestNumber}`).pipe(
      HttpClientRequest.setHeaders(requestHeaders),
    ),
    schema: PullRequestDetailSchema,
    operation: "read the pull request",
  });
  const [checkRuns, combinedStatus, reviews, reviewComments] = yield* Effect.all(
    [
      executeOptionalJson({
        client: options.client,
        request: HttpClientRequest.get(
          `${repositoryPath}/commits/${pullRequest.head.sha}/check-runs?per_page=100`,
        ).pipe(HttpClientRequest.setHeaders(requestHeaders)),
        schema: CheckRunsSchema,
        operation: "read the pull request's checks",
      }),
      executeOptionalJson({
        client: options.client,
        request: HttpClientRequest.get(
          `${repositoryPath}/commits/${pullRequest.head.sha}/status`,
        ).pipe(HttpClientRequest.setHeaders(requestHeaders)),
        schema: CombinedStatusSchema,
        operation: "read the pull request's commit status",
      }),
      executeOptionalJson({
        client: options.client,
        request: HttpClientRequest.get(
          `${repositoryPath}/pulls/${options.pullRequestNumber}/reviews?per_page=100`,
        ).pipe(HttpClientRequest.setHeaders(requestHeaders)),
        schema: ReviewsSchema,
        operation: "read the pull request's reviews",
      }),
      executeOptionalJson({
        client: options.client,
        request: HttpClientRequest.get(
          `${repositoryPath}/pulls/${options.pullRequestNumber}/comments?per_page=${REVIEW_COMMENT_PAGE}`,
        ).pipe(HttpClientRequest.setHeaders(requestHeaders)),
        schema: ReviewCommentsSchema,
        operation: "read the pull request's review comments",
      }),
    ],
    { concurrency: 4 },
  );
  const runs = Option.getOrElse(checkRuns, () => ({ check_runs: [] })).check_runs.map((run) => ({
    id: run.id,
    name: run.name,
    state: checkRunState(run.status, run.conclusion),
    conclusion: run.conclusion ?? run.status,
    detailsUrl: run.details_url ?? undefined,
    summary: clipText(
      [run.output?.title, run.output?.summary].filter(Boolean).join(": "),
      BODY_CHAR_LIMIT,
    ),
  }));
  const statuses = Option.getOrElse(combinedStatus, () => ({ statuses: [] })).statuses.map(
    (status) => ({
      name: status.context,
      state: commitStatusState(status.state),
      conclusion: status.state,
      detailsUrl: status.target_url ?? undefined,
    }),
  );
  const states = [...runs, ...statuses].map(({ state }) => state);
  const countChecks = (state: CheckState) => states.filter((current) => current === state).length;
  const failingRuns = yield* Effect.forEach(
    runs.filter((run) => run.state === "failure").slice(0, FAILING_CHECK_LIMIT),
    ({ id, name, conclusion, detailsUrl, summary }) =>
      checkRunAnnotations({
        client: options.client,
        requestHeaders,
        repositoryPath,
        checkRunId: id,
      }).pipe(
        Effect.map((annotations) => ({ name, conclusion, detailsUrl, summary, annotations })),
      ),
    { concurrency: 4 },
  );
  const failing = [
    ...failingRuns,
    ...statuses
      .filter((status) => status.state === "failure")
      .map(({ name, conclusion, detailsUrl }) => ({ name, conclusion, detailsUrl })),
  ].slice(0, FAILING_CHECK_LIMIT);
  const reviewList = Option.getOrElse(reviews, () => []);
  const countReviews = (state: string) =>
    reviewList.filter((review) => review.state === state).length;
  const comments = Option.getOrElse(reviewComments, () => []);

  return {
    repository: options.repository.fullName,
    number: pullRequest.number,
    title: pullRequest.title,
    url: pullRequest.html_url,
    state: pullRequestState(pullRequest.merged, pullRequest.state),
    draft: pullRequest.draft,
    branch: pullRequest.head.ref,
    author: githubAuthor(pullRequest.user),
    headSha: pullRequest.head.sha,
    mergeable: pullRequest.mergeable ?? undefined,
    mergeableState: pullRequest.mergeable_state,
    checks: {
      available: Option.isSome(checkRuns) || Option.isSome(combinedStatus),
      total: states.length,
      success: countChecks("success"),
      failure: countChecks("failure"),
      pending: countChecks("pending"),
      failing,
    },
    reviews: {
      approved: countReviews("APPROVED"),
      changesRequested: countReviews("CHANGES_REQUESTED"),
      commented: countReviews("COMMENTED"),
      latest: reviewList
        .slice(-LATEST_REVIEW_LIMIT)
        .reverse()
        .map((review) => ({
          author: review.user?.login ?? "unknown",
          state: review.state,
          submittedAt: review.submitted_at,
          body: clipText(review.body, BODY_CHAR_LIMIT),
          url: review.html_url,
        })),
    },
    reviewComments: {
      count: comments.length,
      truncated: comments.length >= REVIEW_COMMENT_PAGE,
      latest: comments.slice(-LATEST_REVIEW_COMMENT_LIMIT).map((comment) => ({
        id: comment.id,
        author: comment.user?.login ?? "unknown",
        path: comment.path,
        line: comment.line ?? undefined,
        body: clipText(comment.body, BODY_CHAR_LIMIT) ?? "",
        inReplyToId: comment.in_reply_to_id,
        url: comment.html_url,
        createdAt: comment.created_at,
      })),
    },
    updatedAt: pullRequest.updated_at,
  } satisfies Omit<PullRequestStatusResult, "localHeadPublished" | "ownPullRequest">;
});
