import {
  endGroup,
  error,
  getIDToken,
  getInput,
  info,
  notice,
  setFailed,
  setOutput,
  setSecret,
  startGroup,
  warning,
} from "@actions/core";
import { context, getOctokit } from "@actions/github";
import { Path } from "@effect/platform";
import { Array, Config, Effect, Layer } from "effect";
import { IssueCommentError, OidcTokenUnavailableError } from "./errors";
import { ActionToolkit, IssueComments } from "./services";
import { workflowContextOf } from "./workflowContext";

type GitHubClient = ReturnType<typeof getOctokit>;

interface GitHubComment {
  readonly id: number;
  readonly body?: string;
  readonly html_url: string;
  readonly user: { readonly type: string } | null;
}

const COMMENTS_PAGE_SIZE = 100;

const BOT_USER_TYPE = "Bot";

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

const commentOf = ({ id, body, html_url, user }: GitHubComment) => ({
  id,
  body: body ?? "",
  url: html_url,
  authorIsBot: user?.type === BOT_USER_TYPE,
});

export const ActionToolkitLive = Layer.effect(
  ActionToolkit,
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const workspace = yield* Config.string("GITHUB_WORKSPACE").pipe(
      Config.withDefault(path.resolve(".")),
    );

    return {
      context: workflowContextOf({
        eventName: context.eventName,
        ref: context.ref,
        sha: context.sha,
        repository: `${context.repo.owner}/${context.repo.repo}`,
        workspace,
        payload: context.payload,
      }),
      input: (name) => Effect.sync(() => getInput(name)),
      idToken: (audience) =>
        Effect.tryPromise({
          try: () => getIDToken(audience),
          catch: (cause) => new OidcTokenUnavailableError({ detail: messageOf(cause) }),
        }),
      setSecret: (value) => Effect.sync(() => setSecret(value)),
      setOutput: (name, value) => Effect.sync(() => setOutput(name, value)),
      info: (message) => Effect.sync(() => info(message)),
      notice: (message, annotation) => Effect.sync(() => notice(message, annotation)),
      warning: (message, annotation) => Effect.sync(() => warning(message, annotation)),
      error: (message, annotation) => Effect.sync(() => error(message, annotation)),
      fail: (message) => Effect.sync(() => setFailed(message)),
      group: (name, effect) =>
        Effect.acquireUseRelease(
          Effect.sync(() => startGroup(name)),
          () => effect,
          () => Effect.sync(endGroup),
        ),
    };
  }),
);

export const IssueCommentsLive = Layer.effect(
  IssueComments,
  Effect.gen(function* () {
    const toolkit = yield* ActionToolkit;

    const token = yield* toolkit.input("github-token");
    const { owner, repo } = context.repo;
    const request = <A>(send: (client: GitHubClient) => Promise<A>) =>
      Effect.tryPromise({
        try: () => send(getOctokit(token)),
        catch: (cause) => new IssueCommentError({ detail: messageOf(cause) }),
      });

    return {
      list: (issueNumber) =>
        request((client) =>
          client.paginate(client.rest.issues.listComments, {
            owner,
            repo,
            issue_number: issueNumber,
            per_page: COMMENTS_PAGE_SIZE,
          }),
        ).pipe(Effect.map(Array.map(commentOf))),
      create: ({ issueNumber, body }) =>
        request((client) =>
          client.rest.issues.createComment({ owner, repo, issue_number: issueNumber, body }),
        ).pipe(Effect.map(({ data }) => commentOf(data))),
      update: ({ commentId, body }) =>
        request((client) =>
          client.rest.issues.updateComment({ owner, repo, comment_id: commentId, body }),
        ).pipe(Effect.map(({ data }) => commentOf(data))),
    };
  }),
);
