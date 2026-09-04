import type { PullRequestStatusResult, RepositorySummary } from "#ai/tools/coding/schemas";
import { type HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Config, Effect, Option, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";

const PullRequestSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  html_url: Schema.String,
  draft: Schema.Boolean,
  state: Schema.String,
  user: Schema.optional(Schema.Struct({ id: Schema.Number, login: Schema.String })),
  head: Schema.Struct({ ref: Schema.String, label: Schema.optional(Schema.String) }),
  base: Schema.Struct({ ref: Schema.String }),
});

const GithubAppSchema = Schema.Struct({ id: Schema.Number, slug: Schema.String });

const GithubBotSchema = Schema.Struct({ id: Schema.Number, login: Schema.String });

const PullRequestsSchema = Schema.Array(PullRequestSchema);

export interface GithubAppBotIdentity {
  readonly id: number;
  readonly login: string;
}

const PullRequestDetailSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  html_url: Schema.String,
  draft: Schema.Boolean,
  state: Schema.String,
  merged: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  mergeable: Schema.optional(Schema.NullOr(Schema.Boolean)),
  mergeable_state: Schema.optional(Schema.String),
  updated_at: Schema.String,
  head: Schema.Struct({ ref: Schema.String, sha: Schema.String }),
});

const CheckRunsSchema = Schema.Struct({
  check_runs: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      details_url: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

const CombinedStatusSchema = Schema.Struct({
  statuses: Schema.Array(
    Schema.Struct({
      context: Schema.String,
      state: Schema.String,
      target_url: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

const ReviewsSchema = Schema.Array(
  Schema.Struct({
    user: Schema.NullOr(Schema.Struct({ login: Schema.String })),
    state: Schema.String,
    submitted_at: Schema.optional(Schema.String),
  }),
);

const ReviewCommentsSchema = Schema.Array(Schema.Struct({ id: Schema.Number }));

const FAILING_CHECK_LIMIT = 20;
const LATEST_REVIEW_LIMIT = 10;
const REVIEW_COMMENT_PAGE = 100;
const SUCCESSFUL_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

type CheckState = "success" | "failure" | "pending";

const checkRunState = (status: string, conclusion: string | null): CheckState => {
  if (status !== "completed") return "pending";

  return conclusion !== null && SUCCESSFUL_CONCLUSIONS.has(conclusion) ? "success" : "failure";
};

const pullRequestState = (merged: boolean, state: string) => {
  if (merged) return "merged" as const;

  return state === "open" ? ("open" as const) : ("closed" as const);
};

const commitStatusState = (state: string): CheckState => {
  if (state === "success") return "success";
  if (state === "pending") return "pending";

  return "failure";
};

export interface SubmitGithubDraftOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly branch: string;
  readonly title: string;
  readonly body: string;
  readonly pullRequestNumber: number | null;
}

const headers = (accessToken: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${accessToken}`,
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const executeJson = Effect.fn("githubCodingPullRequests.executeJson")(function* <A, I, R>(options: {
  readonly client: HttpClient.HttpClient;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  return yield* options.client.execute(options.request).pipe(
    Effect.andThen(HttpClientResponse.filterStatusOk),
    Effect.andThen(HttpClientResponse.schemaBodyJson(options.schema)),
    Effect.tapErrorCause((cause) =>
      Effect.logWarning("A GitHub coding request failed", cause).pipe(
        Effect.annotateLogs({ operation: options.operation }),
      ),
    ),
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: options.operation,
          message: `GitHub couldn't ${options.operation}.`,
        }),
    ),
  );
});

export const configuredGithubAppBotIdentity = Effect.fn(
  "githubCodingPullRequests.configuredAppBotIdentity",
)(function* (options: { readonly client: HttpClient.HttpClient; readonly accessToken: string }) {
  const configuredSlug = yield* Config.string("GITHUB_APP_SLUG").pipe(
    Effect.mapError(
      () =>
        new CodingGithubUnavailableError({
          operation: "read the configured GitHub App identity",
          message: "The configured GitHub App identity is unavailable.",
        }),
    ),
  );
  const app = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/apps/${encodeURIComponent(configuredSlug)}`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: GithubAppSchema,
    operation: "read the configured GitHub App identity",
  });
  if (app.slug !== configuredSlug) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the configured GitHub App identity",
      message: "GitHub returned a different App from the one configured for Reintersect.",
    });
  }

  const botLogin = `${app.slug}[bot]`;
  const bot = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(`${GITHUB_API_BASE}/users/${encodeURIComponent(botLogin)}`).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
    ),
    schema: GithubBotSchema,
    operation: "read the configured GitHub App bot identity",
  });
  if (bot.login !== botLogin) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the configured GitHub App bot identity",
      message: "GitHub returned a different bot from the one configured for Reintersect.",
    });
  }

  return { id: bot.id, login: bot.login } satisfies GithubAppBotIdentity;
});

const executeOptionalJson = Effect.fn("githubCodingPullRequests.executeOptionalJson")(function* <
  A,
  I,
  R,
>(options: {
  readonly client: HttpClient.HttpClient;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly schema: Schema.Schema<A, I, R>;
  readonly operation: string;
}) {
  const unavailable = () =>
    new CodingGithubUnavailableError({
      operation: options.operation,
      message: `GitHub couldn't ${options.operation}.`,
    });
  const response = yield* options.client
    .execute(options.request)
    .pipe(Effect.mapError(unavailable));
  if (response.status === 403 || response.status === 404) return Option.none<A>();
  if (response.status < 200 || response.status >= 300) return yield* unavailable();

  return Option.some(
    yield* HttpClientResponse.schemaBodyJson(options.schema)(response).pipe(
      Effect.mapError(unavailable),
    ),
  );
});

export interface ReadGithubPullRequestOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly pullRequestNumber: number;
}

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
  const checks = [
    ...Option.getOrElse(checkRuns, () => ({ check_runs: [] })).check_runs.map((run) => ({
      name: run.name,
      state: checkRunState(run.status, run.conclusion),
      conclusion: run.conclusion ?? run.status,
      detailsUrl: run.details_url ?? undefined,
    })),
    ...Option.getOrElse(combinedStatus, () => ({ statuses: [] })).statuses.map((status) => ({
      name: status.context,
      state: commitStatusState(status.state),
      conclusion: status.state,
      detailsUrl: status.target_url ?? undefined,
    })),
  ];
  const countChecks = (state: CheckState) => checks.filter((check) => check.state === state).length;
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
    headSha: pullRequest.head.sha,
    mergeable: pullRequest.mergeable ?? undefined,
    mergeableState: pullRequest.mergeable_state,
    checks: {
      available: Option.isSome(checkRuns) || Option.isSome(combinedStatus),
      total: checks.length,
      success: countChecks("success"),
      failure: countChecks("failure"),
      pending: countChecks("pending"),
      failing: checks
        .filter((check) => check.state === "failure")
        .slice(0, FAILING_CHECK_LIMIT)
        .map(({ name, conclusion, detailsUrl }) => ({ name, conclusion, detailsUrl })),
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
        })),
    },
    reviewComments: { count: comments.length, truncated: comments.length >= REVIEW_COMMENT_PAGE },
    updatedAt: pullRequest.updated_at,
  } satisfies Omit<PullRequestStatusResult, "localHeadPublished">;
});

const discoverDraft = Effect.fn("githubCodingPullRequests.discoverDraft")(function* (
  options: SubmitGithubDraftOptions,
) {
  if (options.pullRequestNumber !== null) return options.pullRequestNumber;

  const discovered = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(
      `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls?state=open&head=${encodeURIComponent(`${options.repository.owner}:${options.branch}`)}&base=${encodeURIComponent(options.repository.defaultBranch)}&per_page=100`,
    ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
    schema: PullRequestsSchema,
    operation: "look for an existing draft pull request",
  });
  const matching = Array.filter(
    discovered,
    ({ base, draft, head, state }) =>
      draft &&
      state === "open" &&
      head.ref === options.branch &&
      head.label === `${options.repository.owner}:${options.branch}` &&
      base.ref === options.repository.defaultBranch,
  );
  if (matching.length > 1) {
    return yield* new CodingGithubUnavailableError({
      operation: "look for an existing draft pull request",
      message: "More than one open draft pull request already points at this branch.",
      suggestedRecovery: "Close all but one of them on GitHub, then try again.",
    });
  }

  return Option.getOrNull(Array.head(matching))?.number ?? null;
});

export const validateGithubDraft = Effect.fn("githubCodingPullRequests.validateDraft")(
  function* (options: {
    readonly client: HttpClient.HttpClient;
    readonly accessToken: string;
    readonly repository: RepositorySummary;
    readonly branch: string;
    readonly pullRequestNumber: number;
  }) {
    const existing = yield* executeJson({
      client: options.client,
      request: HttpClientRequest.get(
        `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${options.pullRequestNumber}`,
      ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
      schema: PullRequestSchema,
      operation: "read the draft pull request",
    });
    if (
      !existing.draft ||
      existing.state !== "open" ||
      existing.head.ref !== options.branch ||
      existing.base.ref !== options.repository.defaultBranch
    ) {
      return yield* new CodingGithubUnavailableError({
        operation: "update the draft pull request",
        message: "The pull request Reintersect opened for this branch is no longer an open draft.",
      });
    }
  },
);

export const submitGithubDraft = Effect.fn("githubCodingPullRequests.submit")(function* (
  options: SubmitGithubDraftOptions,
) {
  const pullRequestNumber = yield* discoverDraft(options);
  if (pullRequestNumber !== null) {
    yield* validateGithubDraft({ ...options, pullRequestNumber });
  }

  const endpoint =
    pullRequestNumber === null
      ? `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls`
      : `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${pullRequestNumber}`;
  const appBotIdentity =
    pullRequestNumber === null
      ? yield* configuredGithubAppBotIdentity({
          client: options.client,
          accessToken: options.accessToken,
        })
      : undefined;
  const request =
    pullRequestNumber === null
      ? HttpClientRequest.post(endpoint).pipe(
          HttpClientRequest.setHeaders(headers(options.accessToken)),
          HttpClientRequest.bodyUnsafeJson({
            title: options.title,
            body: options.body,
            head: options.branch,
            base: options.repository.defaultBranch,
            draft: true,
          }),
        )
      : HttpClientRequest.patch(endpoint).pipe(
          HttpClientRequest.setHeaders(headers(options.accessToken)),
          HttpClientRequest.bodyUnsafeJson({
            title: options.title,
            body: options.body,
            state: "open",
          }),
        );
  const pullRequest = yield* executeJson({
    client: options.client,
    request,
    schema: PullRequestSchema,
    operation:
      pullRequestNumber === null
        ? "create the draft pull request"
        : "update the draft pull request",
  });
  if (!pullRequest.draft || pullRequest.state !== "open") {
    return yield* new CodingGithubUnavailableError({
      operation: "submit the draft pull request",
      message: "GitHub didn't keep the pull request as an open draft.",
    });
  }
  if (appBotIdentity !== undefined && pullRequest.user?.id !== appBotIdentity.id) {
    return yield* new CodingGithubUnavailableError({
      operation: "verify the draft pull request creator",
      message: "GitHub didn't create the pull request as the configured Reintersect App.",
    });
  }

  return {
    repository: options.repository.fullName,
    number: pullRequest.number,
    title: pullRequest.title,
    url: pullRequest.html_url,
    draft: pullRequest.draft,
    branch: pullRequest.head.ref,
    created: pullRequestNumber === null,
  };
});
