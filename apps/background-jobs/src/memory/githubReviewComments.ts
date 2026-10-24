import type { IntegrationAdapterError } from "@reintersect/effect/errors";
import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import type { GithubInlineReviewComment } from "@reintersect/effect/services/githubPullRequests";
import { parseGithubPullRequestRef } from "@reintersect/effect/schema";
import { githubReviewComment } from "@reintersect/effect/services";
import { listPullRequestReviewComments } from "@reintersect/effect/services/githubPullRequests";
import { Array, Duration, Effect, Option, pipe, Redacted, Schedule } from "effect";
import { GithubCoding } from "#services/githubCoding";

const REVIEW_SUBMITTED_ACTION = "review_submitted";
const REVIEW_EVENT_ID = /^review:(\d+)$/u;
const GITHUB_REVIEW_COMMENT_FIRST_PAGE = 1;
const GITHUB_REVIEW_COMMENT_MAX_PAGES = 3;
const GITHUB_REVIEW_COMMENT_RETRIES = 3;
const GITHUB_REVIEW_COMMENT_RETRY_DELAY = Duration.seconds(1);
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

const transientGithubFailure = ({ cause }: IntegrationAdapterError) =>
  cause._tag === "IntegrationFailedToExecuteRequestCause" &&
  (cause.status === undefined ||
    cause.status === TOO_MANY_REQUESTS ||
    cause.status >= SERVER_ERROR);

const reviewCommentRetry = Schedule.exponential(GITHUB_REVIEW_COMMENT_RETRY_DELAY, 2).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(GITHUB_REVIEW_COMMENT_RETRIES)),
);

interface ReviewCommentPages {
  readonly comments: ReadonlyArray<GithubInlineReviewComment>;
  readonly exhausted: boolean;
  readonly page: number;
}

const NO_REVIEW_COMMENTS_READ: ReviewCommentPages = {
  comments: [],
  exhausted: false,
  page: GITHUB_REVIEW_COMMENT_FIRST_PAGE,
};

const submittedReview = (event: ConnectorMemoryEvent) =>
  pipe(
    Option.liftPredicate(
      event,
      ({ action, provider }) => provider === "github" && action === REVIEW_SUBMITTED_ACTION,
    ),
    Option.flatMap(({ eventId, externalRef, github }) =>
      Option.all({
        details: Option.fromNullable(github),
        pullRequest: parseGithubPullRequestRef(externalRef),
        reviewId: Option.map(Option.fromNullable(REVIEW_EVENT_ID.exec(eventId)), (match) =>
          Number(match[1]),
        ),
      }),
    ),
  );

const commentLocation = ({ line, path }: GithubInlineReviewComment) =>
  Option.match(Option.fromNullable(line), {
    onNone: () => `On ${path}:`,
    onSome: (value) => `On ${path} line ${value}:`,
  });

const inlineComment = (comment: GithubInlineReviewComment) =>
  Option.map(
    Option.liftPredicate(comment.body.trim(), (body) => body.length > 0),
    (body) =>
      githubReviewComment({
        body: `${commentLocation(comment)}\n${body}`,
        createdAt: comment.created_at,
        id: String(comment.id),
        user: comment.user,
      }),
  );

export interface WithGithubReviewCommentsOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const withGithubReviewComments = Effect.fn("memory.githubReviewComments.append")(function* ({
  event,
  organizationId,
}: WithGithubReviewCommentsOptions) {
  const githubCoding = yield* GithubCoding;

  const review = submittedReview(event);

  if (Option.isNone(review)) return event;

  const { details, pullRequest, reviewId } = review.value;
  const logContext = {
    eventId: event.eventId,
    externalRef: event.externalRef,
    organizationId,
  };
  const credential = yield* githubCoding.sandboxCredential({
    orgId: organizationId,
    repositoryIds: [details.repositoryId],
  });

  if (Option.isNone(credential)) {
    yield* Effect.logWarning(
      "Extracting a GitHub review without its inline comments: no GitHub credential",
      logContext,
    );

    return event;
  }

  const installationToken = Redacted.make(credential.value.accessToken);

  return yield* Effect.iterate(NO_REVIEW_COMMENTS_READ, {
    while: ({ exhausted, page }) => !exhausted && page <= GITHUB_REVIEW_COMMENT_MAX_PAGES,
    body: ({ comments, page }) =>
      listPullRequestReviewComments({
        fullName: pullRequest.repositoryFullName,
        installationToken,
        number: pullRequest.number,
        page,
        reviewId,
      }).pipe(
        Effect.retry({ schedule: reviewCommentRetry, while: transientGithubFailure }),
        Effect.map(
          (read): ReviewCommentPages => ({
            comments: [...comments, ...read.comments],
            exhausted: read.exhausted,
            page: page + 1,
          }),
        ),
      ),
  }).pipe(
    Effect.map(({ comments }) => ({
      ...event,
      comments: [...event.comments, ...Array.filterMap(comments, inlineComment)],
    })),
    Effect.catchTag("IntegrationAdapterError", (error) =>
      Effect.logWarning("GitHub did not answer with the inline comments of this review", {
        ...logContext,
        cause: error.cause._tag,
      }).pipe(Effect.as(event)),
    ),
  );
});
