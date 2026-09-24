import type { SummarizeGithubReviewsOptions } from "./types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Option, Schema } from "effect";
import { readGithubReferenceResponse } from "./http";

const GITHUB_REVIEW_PAGE_SIZE = 100;
const GITHUB_REVIEWER_LIMIT = 50;

export const GithubReviewsResponse = Schema.Array(
  Schema.Struct({
    state: Schema.String,
    user: Schema.optional(Schema.NullOr(Schema.Struct({ login: Schema.String }))),
  }),
).pipe(Schema.maxItems(GITHUB_REVIEW_PAGE_SIZE));

type GithubReview = (typeof GithubReviewsResponse.Type)[number];

const decisiveState = (state: string) => {
  if (state === "APPROVED") return "approved" as const;
  if (state === "CHANGES_REQUESTED") return "changes_requested" as const;
  if (state === "DISMISSED") return "dismissed" as const;

  return null;
};

const reviewerState = (own: ReadonlyArray<GithubReview>) =>
  Option.getOrNull(
    Array.findLast(own, (review) => Option.fromNullable(decisiveState(review.state))),
  ) ?? (Array.some(own, (review) => review.state === "COMMENTED") ? ("commented" as const) : null);

const reviewDecision = (
  reviewers: ReadonlyArray<{ readonly state: string }>,
  requestedReviewers: ReadonlyArray<string>,
) => {
  if (Array.some(reviewers, (reviewer) => reviewer.state === "changes_requested"))
    return "changes_requested" as const;
  if (Array.some(reviewers, (reviewer) => reviewer.state === "approved"))
    return "approved" as const;

  return requestedReviewers.length > 0 ? ("review_required" as const) : null;
};

export const summarizeGithubReviews = ({
  reviews,
  requestedReviewers,
}: SummarizeGithubReviewsOptions) => {
  const logins = Array.dedupe(
    Array.filterMap(reviews, (review) => Option.fromNullable(review.user?.login)),
  );
  const reviewers = Array.take(
    Array.filterMap(logins, (login) =>
      Option.map(
        Option.fromNullable(
          reviewerState(Array.filter(reviews, (review) => review.user?.login === login)),
        ),
        (state) => ({ login, state }),
      ),
    ),
    GITHUB_REVIEWER_LIMIT,
  );

  return { reviewers, reviewDecision: reviewDecision(reviewers, requestedReviewers) };
};

const reviewsUnavailable = Effect.logWarning("GitHub pull request reviews are unavailable").pipe(
  Effect.as(null),
);

export const readGithubPullRequestReviews = Effect.fn("GithubReferences.readReviews")(
  function* (repoUrl: string, number: number) {
    const client = yield* HttpClient.HttpClient;

    const response = yield* client
      .get(`${repoUrl}/pulls/${number}/reviews?per_page=${GITHUB_REVIEW_PAGE_SIZE}`)
      .pipe(Effect.flatMap(readGithubReferenceResponse));
    const reviews = yield* HttpClientResponse.schemaBodyJson(GithubReviewsResponse)(response);

    if (/rel="next"/.test(response.headers.link ?? "")) return yield* reviewsUnavailable;

    return reviews;
  },
  Effect.catchTags({
    ExternalReferenceNotFound: () => reviewsUnavailable,
    ParseError: () => reviewsUnavailable,
    RequestError: () => reviewsUnavailable,
    ResponseError: () => reviewsUnavailable,
  }),
);
