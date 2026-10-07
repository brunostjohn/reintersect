import type { HttpClient } from "@effect/platform";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClientRequest } from "@effect/platform";
import { Effect, Option, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { PullRequestSchema, pullRequestState } from "./githubCodingPullRequestSchemas";
import { executeJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

interface ClosePullRequestOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly pullRequestNumber: number;
  readonly comment: Option.Option<string>;
}

export const closeGithubPullRequest = Effect.fn("githubCodingPullRequests.close")(function* (
  options: ClosePullRequestOptions,
) {
  const pullRequestPath = `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${options.pullRequestNumber}`;
  const pullRequest = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.get(pullRequestPath).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
    ),
    schema: PullRequestSchema,
    operation: "read the pull request",
  });
  const summary = {
    number: pullRequest.number,
    url: pullRequest.html_url,
    branch: pullRequest.head.ref,
  };
  const state = pullRequestState(pullRequest.merged, pullRequest.state);
  if (state !== "open") return { ...summary, state, alreadyClosed: true };

  yield* Option.match(options.comment, {
    onNone: () => Effect.void,
    onSome: (body) =>
      executeJson({
        client: options.client,
        request: HttpClientRequest.post(
          `${GITHUB_API_BASE}/repos/${options.repository.fullName}/issues/${options.pullRequestNumber}/comments`,
        ).pipe(
          HttpClientRequest.setHeaders(headers(options.accessToken)),
          HttpClientRequest.bodyUnsafeJson({ body }),
        ),
        schema: Schema.Struct({ id: Schema.Number }),
        operation: "comment on the pull request",
      }),
  });

  const closed = yield* executeJson({
    client: options.client,
    request: HttpClientRequest.patch(pullRequestPath).pipe(
      HttpClientRequest.setHeaders(headers(options.accessToken)),
      HttpClientRequest.bodyUnsafeJson({ state: "closed" }),
    ),
    schema: PullRequestSchema,
    operation: "close the pull request",
  });
  const closedState = pullRequestState(closed.merged, closed.state);
  if (closedState === "open") {
    return yield* new CodingGithubUnavailableError({
      operation: "close the pull request",
      message: "GitHub kept the pull request open.",
    });
  }

  return { ...summary, state: closedState, alreadyClosed: false };
});
