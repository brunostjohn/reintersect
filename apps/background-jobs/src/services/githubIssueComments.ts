import { type HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Schema } from "effect";
import { executeJson, GITHUB_API_BASE, headers } from "./githubCodingRequests";

const IssueCommentSchema = Schema.Struct({ id: Schema.Number, html_url: Schema.String });

export interface CreateGithubIssueCommentOptions {
  readonly accessToken: string;
  readonly client: HttpClient.HttpClient;
  readonly repositoryFullName: string;
  readonly number: number;
  readonly body: string;
}

export interface UpdateGithubIssueCommentOptions {
  readonly accessToken: string;
  readonly client: HttpClient.HttpClient;
  readonly repositoryFullName: string;
  readonly commentId: string;
  readonly body: string;
}

const issueComment = (
  { accessToken, body, client }: CreateGithubIssueCommentOptions | UpdateGithubIssueCommentOptions,
  request: HttpClientRequest.HttpClientRequest,
  operation: string,
) =>
  executeJson({
    client,
    request: request.pipe(
      HttpClientRequest.setHeaders(headers(accessToken)),
      HttpClientRequest.bodyUnsafeJson({ body }),
    ),
    schema: IssueCommentSchema,
    operation,
  }).pipe(Effect.map((comment) => ({ id: String(comment.id), url: comment.html_url })));

export const createGithubIssueComment = Effect.fn("githubIssueComments.create")(
  (options: CreateGithubIssueCommentOptions) =>
    issueComment(
      options,
      HttpClientRequest.post(
        `${GITHUB_API_BASE}/repos/${options.repositoryFullName}/issues/${options.number}/comments`,
      ),
      "post the comment",
    ),
);

export const updateGithubIssueComment = Effect.fn("githubIssueComments.update")(
  (options: UpdateGithubIssueCommentOptions) =>
    issueComment(
      options,
      HttpClientRequest.patch(
        `${GITHUB_API_BASE}/repos/${options.repositoryFullName}/issues/comments/${options.commentId}`,
      ),
      "update the comment",
    ),
);
