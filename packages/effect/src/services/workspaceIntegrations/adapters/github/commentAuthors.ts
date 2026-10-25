import type { UrlParams } from "@effect/platform";
import { Headers, HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Effect, Option, Redacted, Schedule, Schema } from "effect";
import { GITHUB_API_BASE } from "#services/integrations/adapters/github/constants";
import { wrapRequestEffectErrors } from "#services/integrations/adapters/utils";

const GITHUB_API_VERSION = "2022-11-28";

const GITHUB_FORBIDDEN_STATUS = 403;

const GITHUB_TOO_MANY_REQUESTS_STATUS = 429;

const GITHUB_RATE_LIMIT_RETRIES = 4;

const GITHUB_LISTING_PAGE_SIZE = 100;

const GITHUB_RATE_LIMIT_RETRY = Schedule.exponential("2 seconds").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(GITHUB_RATE_LIMIT_RETRIES)),
);

const GithubUserSchema = Schema.Struct({
  login: Schema.String,
  type: Schema.optional(Schema.NullOr(Schema.String)),
});

const GithubAuthoredItemSchema = Schema.Struct({
  id: Schema.Number,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  user: Schema.optional(Schema.NullOr(GithubUserSchema)),
  performed_via_github_app: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        slug: Schema.optional(Schema.NullOr(Schema.String)),
        name: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
});

export type GithubAuthoredItem = typeof GithubAuthoredItemSchema.Type;

const GithubPullRequestTextSchema = Schema.Struct({
  title: Schema.String,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  user: Schema.optional(Schema.NullOr(GithubUserSchema)),
});

export type GithubPullRequestText = typeof GithubPullRequestTextSchema.Type;

const GithubRateLimitSchema = Schema.Struct({
  resources: Schema.Struct({
    core: Schema.Struct({ limit: Schema.Number, remaining: Schema.Number }),
  }),
});

const decodeRemaining = Schema.decodeUnknownOption(Schema.NumberFromString);

export class GithubRateLimitedError extends Schema.TaggedError<GithubRateLimitedError>()(
  "GithubRateLimitedError",
  { status: Schema.Number },
) {}

export class GithubBudgetReservedError extends Schema.TaggedError<GithubBudgetReservedError>()(
  "GithubBudgetReservedError",
  { remaining: Schema.Number },
) {}

const installationHeaders = (installationToken: Redacted.Redacted<string>) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${Redacted.value(installationToken)}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const rateLimited = ({ headers, status }: HttpClientResponse.HttpClientResponse) =>
  status === GITHUB_TOO_MANY_REQUESTS_STATUS ||
  (status === GITHUB_FORBIDDEN_STATUS &&
    (Option.isSome(Headers.get(headers, "retry-after")) ||
      Option.contains(Headers.get(headers, "x-ratelimit-remaining"), "0")));

interface GithubGetOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly path: string;
  readonly urlParams?: UrlParams.Input;
}

const getGithub = Effect.fn("workspaceIntegrations.githubApp.get")(
  function* ({ installationToken, path, urlParams = {} }: GithubGetOptions) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get(`${GITHUB_API_BASE}${path}`).pipe(
      HttpClientRequest.setUrlParams(urlParams),
      HttpClientRequest.setHeaders(installationHeaders(installationToken)),
    );
    const response = yield* client.execute(request).pipe(wrapRequestEffectErrors);

    if (rateLimited(response)) {
      return yield* new GithubRateLimitedError({ status: response.status });
    }

    return yield* HttpClientResponse.filterStatusOk(response).pipe(wrapRequestEffectErrors);
  },
  (effect) =>
    effect.pipe(
      Effect.retry({
        schedule: GITHUB_RATE_LIMIT_RETRY,
        while: Schema.is(GithubRateLimitedError),
      }),
    ),
);

interface ReadGithubJsonOptions<A, I> extends GithubGetOptions {
  readonly schema: Schema.Schema<A, I>;
}

const readGithubJson = <A, I>({ schema, ...options }: ReadGithubJsonOptions<A, I>) =>
  getGithub(options).pipe(
    Effect.flatMap((response) =>
      HttpClientResponse.schemaBodyJson(schema)(response).pipe(wrapRequestEffectErrors),
    ),
  );

export interface GetGithubRateLimitOptions {
  readonly installationToken: Redacted.Redacted<string>;
}

export const getGithubRateLimit = Effect.fn("workspaceIntegrations.githubApp.getRateLimit")(
  ({ installationToken }: GetGithubRateLimitOptions) =>
    readGithubJson({ installationToken, path: "/rate_limit", schema: GithubRateLimitSchema }).pipe(
      Effect.map(({ resources }) => resources.core),
    ),
);

interface ReadListingPageOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly path: string;
  readonly page: number;
  readonly reserve: number;
}

const readListingPage = Effect.fn("workspaceIntegrations.githubApp.readListingPage")(function* ({
  installationToken,
  path,
  page,
  reserve,
}: ReadListingPageOptions) {
  const response = yield* getGithub({
    installationToken,
    path,
    urlParams: { per_page: GITHUB_LISTING_PAGE_SIZE, page },
  });
  const remaining = Option.flatMap(
    Headers.get(response.headers, "x-ratelimit-remaining"),
    decodeRemaining,
  );

  if (Option.exists(remaining, (left) => left < reserve)) {
    return yield* new GithubBudgetReservedError({
      remaining: Option.getOrElse(remaining, () => 0),
    });
  }

  return yield* HttpClientResponse.schemaBodyJson(Schema.Array(GithubAuthoredItemSchema))(
    response,
  ).pipe(wrapRequestEffectErrors);
});

interface ListAuthoredOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly path: string;
  readonly maxPages: number;
  readonly reserve: number;
}

const listAuthored = Effect.fn("workspaceIntegrations.githubApp.listAuthored")(function* ({
  installationToken,
  path,
  maxPages,
  reserve,
}: ListAuthoredOptions) {
  const listed = yield* Effect.iterate(
    { page: 0, items: Array.empty<GithubAuthoredItem>(), more: true },
    {
      while: ({ page, more }) => more && page < maxPages,
      body: ({ page, items }) =>
        readListingPage({ installationToken, path, page: page + 1, reserve }).pipe(
          Effect.map((batch) => ({
            page: page + 1,
            items: Array.appendAll(items, batch),
            more: batch.length === GITHUB_LISTING_PAGE_SIZE,
          })),
        ),
    },
  );

  return { items: listed.items, complete: !listed.more };
});

export interface ListGithubPullRequestAuthorsOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly fullName: string;
  readonly number: number;
  readonly maxPages: number;
  readonly reserve: number;
}

export const listGithubIssueCommentAuthors = Effect.fn(
  "workspaceIntegrations.githubApp.listIssueCommentAuthors",
)(({ fullName, number, ...options }: ListGithubPullRequestAuthorsOptions) =>
  listAuthored({ ...options, path: `/repos/${fullName}/issues/${number}/comments` }),
);

export const listGithubReviewCommentAuthors = Effect.fn(
  "workspaceIntegrations.githubApp.listReviewCommentAuthors",
)(({ fullName, number, ...options }: ListGithubPullRequestAuthorsOptions) =>
  listAuthored({ ...options, path: `/repos/${fullName}/pulls/${number}/comments` }),
);

export const listGithubReviewAuthors = Effect.fn(
  "workspaceIntegrations.githubApp.listReviewAuthors",
)(({ fullName, number, ...options }: ListGithubPullRequestAuthorsOptions) =>
  listAuthored({ ...options, path: `/repos/${fullName}/pulls/${number}/reviews` }),
);

export interface GetGithubPullRequestTextOptions {
  readonly installationToken: Redacted.Redacted<string>;
  readonly fullName: string;
  readonly number: number;
}

export const getGithubPullRequestText = Effect.fn(
  "workspaceIntegrations.githubApp.getPullRequestText",
)(({ installationToken, fullName, number }: GetGithubPullRequestTextOptions) =>
  readGithubJson({
    installationToken,
    path: `/repos/${fullName}/pulls/${number}`,
    schema: GithubPullRequestTextSchema,
  }),
);
