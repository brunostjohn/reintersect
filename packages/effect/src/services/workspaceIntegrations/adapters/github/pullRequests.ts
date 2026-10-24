import type { components as GithubWebhookComponents } from "@octokit/openapi-webhooks-types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { wrapRequestEffectErrors } from "#services/integrations/adapters/utils";

const GITHUB_API_VERSION = "2022-11-28";

const GITHUB_PULL_REQUEST_PAGE_SIZE = 50;

const GITHUB_REVIEW_PAGE_SIZE = 100;

const GITHUB_REVIEW_COMMENT_PAGE_SIZE = 100;

const GithubHistoryUserSchema = Schema.Struct({
  login: Schema.String,
  type: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.optional(Schema.NullOr(Schema.String)),
  avatar_url: Schema.optional(Schema.NullOr(Schema.String)),
});

const GithubBranchSchema = Schema.Struct({ ref: Schema.optional(Schema.String) });

const GithubHistoryPullRequestSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  html_url: Schema.String,
  created_at: Schema.String,
  updated_at: Schema.String,
  merged_at: Schema.NullOr(Schema.String),
  draft: Schema.optional(Schema.NullOr(Schema.Boolean)),
  user: Schema.optional(Schema.NullOr(GithubHistoryUserSchema)),
  base: Schema.Struct({
    ...GithubBranchSchema.fields,
    repo: Schema.Struct({
      id: Schema.optional(Schema.Union(Schema.Number, Schema.String)),
      full_name: Schema.String,
    }),
  }),
  head: Schema.optional(Schema.NullOr(GithubBranchSchema)),
});

const GithubHistoryReviewSchema = Schema.Struct({
  id: Schema.Number,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  state: Schema.String,
  submitted_at: Schema.optional(Schema.NullOr(Schema.String)),
  user: Schema.optional(Schema.NullOr(GithubHistoryUserSchema)),
});

const GithubInlineReviewCommentSchema = Schema.Struct({
  id: Schema.Number,
  body: Schema.String,
  path: Schema.String,
  line: Schema.optional(Schema.NullOr(Schema.Number)),
  created_at: Schema.String,
  user: Schema.optional(Schema.NullOr(GithubHistoryUserSchema)),
});

type GithubHistoryPullRequest = typeof GithubHistoryPullRequestSchema.Type;

export type GithubInlineReviewComment = typeof GithubInlineReviewCommentSchema.Type;

type Conforms<Actual, Expected> = Actual extends Expected
  ? true
  : { readonly mismatch: [Actual, Expected] };

type AllConform<Checks extends readonly true[]> = Checks;

export type ConformsToOctokitPullRequest = AllConform<
  [
    Conforms<
      Omit<GithubWebhookComponents["schemas"]["pull-request"], "state" | "merged">,
      GithubHistoryPullRequest
    >,
  ]
>;

const installationHeaders = (installationToken: Redacted.Redacted<string>) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${Redacted.value(installationToken)}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

export interface ListMergedPullRequestsSinceOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly fullName: string;
  readonly since: Date;
  readonly page: number;
}

export const listMergedPullRequestsSince = Effect.fn(
  "workspaceIntegrations.githubApp.listMergedPullRequestsSince",
)(function* ({ installationToken, fullName, since, page }: ListMergedPullRequestsSinceOptions) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.get(`${GITHUB_API_BASE}/repos/${fullName}/pulls`).pipe(
    HttpClientRequest.setUrlParams({
      state: "closed",
      sort: "updated",
      direction: "desc",
      per_page: GITHUB_PULL_REQUEST_PAGE_SIZE,
      page,
    }),
    HttpClientRequest.setHeaders(installationHeaders(installationToken)),
  );

  const closed = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.andThen(
        HttpClientResponse.schemaBodyJson(Schema.Array(GithubHistoryPullRequestSchema)),
      ),
      wrapRequestEffectErrors,
    );

  const sinceMillis = since.getTime();
  const exhausted =
    closed.length < GITHUB_PULL_REQUEST_PAGE_SIZE ||
    Option.exists(Array.head(closed), (newest) => Date.parse(newest.updated_at) < sinceMillis);

  return {
    pullRequests: Array.filter(closed, (pullRequest) =>
      Option.exists(
        Option.fromNullable(pullRequest.merged_at),
        (mergedAt) => Date.parse(mergedAt) >= sinceMillis,
      ),
    ),
    exhausted,
  };
});

export interface ListPullRequestReviewsOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly fullName: string;
  readonly number: number;
}

export const listPullRequestReviews = Effect.fn(
  "workspaceIntegrations.githubApp.listPullRequestReviews",
)(function* ({ installationToken, fullName, number }: ListPullRequestReviewsOptions) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.get(
    `${GITHUB_API_BASE}/repos/${fullName}/pulls/${number}/reviews`,
  ).pipe(
    HttpClientRequest.setUrlParams({ per_page: GITHUB_REVIEW_PAGE_SIZE }),
    HttpClientRequest.setHeaders(installationHeaders(installationToken)),
  );

  return yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.andThen(HttpClientResponse.schemaBodyJson(Schema.Array(GithubHistoryReviewSchema))),
      wrapRequestEffectErrors,
    );
});

export interface ListPullRequestReviewCommentsOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly fullName: string;
  readonly number: number;
  readonly reviewId: number;
  readonly page: number;
}

export const listPullRequestReviewComments = Effect.fn(
  "workspaceIntegrations.githubApp.listPullRequestReviewComments",
)(function* ({
  installationToken,
  fullName,
  number,
  reviewId,
  page,
}: ListPullRequestReviewCommentsOptions) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.get(
    `${GITHUB_API_BASE}/repos/${fullName}/pulls/${number}/reviews/${reviewId}/comments`,
  ).pipe(
    HttpClientRequest.setUrlParams({ per_page: GITHUB_REVIEW_COMMENT_PAGE_SIZE, page }),
    HttpClientRequest.setHeaders(installationHeaders(installationToken)),
  );

  const comments = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.andThen(
        HttpClientResponse.schemaBodyJson(Schema.Array(GithubInlineReviewCommentSchema)),
      ),
      wrapRequestEffectErrors,
    );

  return { comments, exhausted: comments.length < GITHUB_REVIEW_COMMENT_PAGE_SIZE };
});
