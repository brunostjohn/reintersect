import type { HttpClient } from "@effect/platform";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { HttpClientRequest } from "@effect/platform";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Schema } from "effect";
import { CodingActionableError, CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { PullRequestSchema, pullRequestState } from "./githubCodingPullRequestSchemas";
import { executeJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

const MARK_READY_OPERATION = "mark the pull request ready for review";

const MARK_READY_MUTATION = `mutation MarkPullRequestReady($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) {
    pullRequest { isDraft }
  }
}`;

const MarkReadyResponseSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        markPullRequestReadyForReview: Schema.NullOr(
          Schema.Struct({ pullRequest: Schema.Struct({ isDraft: Schema.Boolean }) }),
        ),
      }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});

interface MarkPullRequestReadyOptions {
  readonly client: HttpClient.HttpClient;
  readonly accessToken: string;
  readonly repository: RepositorySummary;
  readonly pullRequestNumber: number;
}

export const markGithubPullRequestReady = Effect.fn("githubCodingPullRequests.markReady")(
  function* (options: MarkPullRequestReadyOptions) {
    const pullRequest = yield* executeJson({
      client: options.client,
      request: HttpClientRequest.get(
        `${GITHUB_API_BASE}/repos/${options.repository.fullName}/pulls/${options.pullRequestNumber}`,
      ).pipe(HttpClientRequest.setHeaders(headers(options.accessToken))),
      schema: PullRequestSchema,
      operation: "read the pull request",
    });
    const state = pullRequestState(pullRequest.merged, pullRequest.state);
    const summary = {
      number: pullRequest.number,
      url: pullRequest.html_url,
      branch: pullRequest.head.ref,
      state,
    };

    if (state !== "open") {
      return yield* new CodingActionableError({
        code: "NO_PULL_REQUEST",
        message: `Pull request #${pullRequest.number} is ${state}, so it can't be marked ready.`,
        suggestedRecovery:
          "Submit the branch again with SubmitDraftPullRequest to open a new draft, then mark that one ready if the person still wants it.",
      });
    }
    if (!pullRequest.draft) return { ...summary, alreadyReady: true };

    const nodeId = yield* Effect.fromNullable(pullRequest.node_id).pipe(
      Effect.mapError(
        () =>
          new CodingGithubUnavailableError({
            operation: MARK_READY_OPERATION,
            message: "GitHub didn't return the pull request's GraphQL id.",
          }),
      ),
    );
    const marked = yield* executeJson({
      client: options.client,
      request: HttpClientRequest.post(`${GITHUB_API_BASE}/graphql`).pipe(
        HttpClientRequest.setHeaders(headers(options.accessToken)),
        HttpClientRequest.bodyUnsafeJson({
          query: MARK_READY_MUTATION,
          variables: { id: nodeId },
        }),
      ),
      schema: MarkReadyResponseSchema,
      operation: MARK_READY_OPERATION,
    });
    const errors = Array.map(marked.errors ?? [], ({ message }) => message);
    if (
      !Array.isEmptyReadonlyArray(errors) ||
      marked.data?.markPullRequestReadyForReview?.pullRequest.isDraft !== false
    ) {
      return yield* new CodingGithubUnavailableError({
        operation: MARK_READY_OPERATION,
        message: Array.isEmptyReadonlyArray(errors)
          ? `GitHub couldn't ${MARK_READY_OPERATION}.`
          : `GitHub couldn't ${MARK_READY_OPERATION}. GitHub replied: ${redactSecrets(errors.join(" ")).slice(0, 600)}`,
      });
    }

    return { ...summary, alreadyReady: false };
  },
);
