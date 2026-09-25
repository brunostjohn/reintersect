import { verify } from "@octokit/webhooks-methods";
import { Data, Effect, Match, Option, Predicate, pipe, Schema, String } from "effect";
import { AppStreamInvalidPayloadError, AppStreamInvalidSignatureError } from "#appStreams/errors";
import { type AppStreamEvent, AppStreamEventBody } from "#appStreams/types";
import {
  GithubActionSchema,
  GithubIssueCommentEventSchema,
  GithubIssuesEventSchema,
  GithubPullRequestEventSchema,
  GithubPullRequestReviewEventSchema,
  GithubPushEventSchema,
  GithubReleaseEventSchema,
  GithubWorkflowRunEventSchema,
} from "./githubPayload";
import {
  type GithubRendered,
  renderIssue,
  renderIssueComment,
  renderPullRequest,
  renderPullRequestReview,
  renderPush,
  renderRelease,
  renderWorkflowRun,
} from "./githubRender";

export type GithubStreamOutcome = Data.TaggedEnum<{
  Event: { readonly event: AppStreamEvent };
  Ping: Record<never, never>;
  Ignored: { readonly kind: string };
}>;

export const GithubStreamOutcome = Data.taggedEnum<GithubStreamOutcome>();

const unrecognizedPayload = () =>
  new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" });

const decodePayload = <A, I>(schema: Schema.Schema<A, I>, json: unknown) =>
  Schema.decodeUnknown(schema)(json).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(unrecognizedPayload())),
  );

const renderGithubEvent = (event: string, json: unknown) =>
  Match.value(event).pipe(
    Match.when("pull_request", () =>
      Effect.map(decodePayload(GithubPullRequestEventSchema, json), renderPullRequest),
    ),
    Match.when("pull_request_review", () =>
      Effect.map(decodePayload(GithubPullRequestReviewEventSchema, json), renderPullRequestReview),
    ),
    Match.when("issues", () =>
      Effect.map(decodePayload(GithubIssuesEventSchema, json), renderIssue),
    ),
    Match.when("issue_comment", () =>
      Effect.map(decodePayload(GithubIssueCommentEventSchema, json), renderIssueComment),
    ),
    Match.when("release", () =>
      Effect.map(decodePayload(GithubReleaseEventSchema, json), renderRelease),
    ),
    Match.when("workflow_run", () =>
      Effect.map(decodePayload(GithubWorkflowRunEventSchema, json), renderWorkflowRun),
    ),
    Match.when("push", () => Effect.map(decodePayload(GithubPushEventSchema, json), renderPush)),
    Match.orElse(() => Effect.succeed(Option.none<GithubRendered>())),
  );

const ignoredKind = (event: string, json: unknown) =>
  pipe(
    Schema.decodeUnknownOption(GithubActionSchema)(json),
    Option.flatMap(({ action }) => Option.fromNullable(action)),
    Option.match({ onNone: () => event, onSome: (action) => `${event}.${action}` }),
  );

interface DecodeGithubStreamEventOptions {
  readonly event: string;
  readonly delivery: Option.Option<string>;
  readonly json: unknown;
}

export const decodeGithubStreamEvent = Effect.fn("appStreams.decodeGithub")(function* ({
  event,
  delivery,
  json,
}: DecodeGithubStreamEventOptions) {
  yield* Effect.annotateCurrentSpan({ githubEvent: event });

  if (String.isEmpty(event.trim())) return yield* unrecognizedPayload();
  if (event === "ping") return GithubStreamOutcome.Ping();

  const rendered = yield* renderGithubEvent(event, json);

  return Option.match(rendered, {
    onNone: () => GithubStreamOutcome.Ignored({ kind: ignoredKind(event, json) }),
    onSome: ({ threadKey, title, markdown }) =>
      GithubStreamOutcome.Event({
        event: {
          source: "github",
          title: Option.some(title),
          body: AppStreamEventBody.Markdown({ markdown }),
          threadKey: Option.some(threadKey),
          persona: { displayName: Option.none(), avatarUrl: Option.none() },
          idempotencyKey: delivery,
        } satisfies AppStreamEvent,
      }),
  });
});

interface VerifyGithubSignatureOptions {
  readonly token: string;
  readonly rawBody: Uint8Array | string;
  readonly signature: Option.Option<string>;
}

export const verifyGithubSignature = ({
  token,
  rawBody,
  signature,
}: VerifyGithubSignatureOptions) =>
  Option.match(signature, {
    onNone: () => Effect.void,
    onSome: (value) =>
      Effect.tryPromise({
        try: () =>
          verify(
            token,
            Predicate.isString(rawBody) ? rawBody : new TextDecoder().decode(rawBody),
            value,
          ),
        catch: () => new AppStreamInvalidSignatureError(),
      }).pipe(
        Effect.filterOrFail(
          (verified) => verified,
          () => new AppStreamInvalidSignatureError(),
        ),
        Effect.asVoid,
      ),
  }).pipe(Effect.withSpan("appStreams.verifyGithubSignature"));
