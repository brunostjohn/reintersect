import type { ConnectorMemoryEvent } from "#schema/connectorEvents";
import { Option, Schema } from "effect";
import { githubPullRequestRef } from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorAddedText, connectorBodyLinks, connectorComment } from "./comments";

const GITHUB_BOT_TYPE = "Bot";

const GithubUserSchema = Schema.Struct({
  login: Schema.String,
  type: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.optional(Schema.NullOr(Schema.String)),
  avatar_url: Schema.optional(Schema.NullOr(Schema.String)),
});

const GithubAppRefSchema = Schema.Struct({
  slug: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.NullOr(Schema.String)),
});

const GithubRepositorySchema = Schema.Struct({
  id: Schema.Union(Schema.Number, Schema.String),
  full_name: Schema.String,
});

const GithubBranchSchema = Schema.Struct({ ref: Schema.String });

const GithubChangesSchema = Schema.Struct({
  body: Schema.optional(
    Schema.NullOr(Schema.Struct({ from: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const GithubPullRequestSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  body: Schema.optional(Schema.NullOr(Schema.String)),
  html_url: Schema.String,
  created_at: Schema.String,
  updated_at: Schema.String,
  merged: Schema.optional(Schema.NullOr(Schema.Boolean)),
  draft: Schema.optional(Schema.NullOr(Schema.Boolean)),
  base: Schema.optional(Schema.NullOr(GithubBranchSchema)),
  head: Schema.optional(Schema.NullOr(GithubBranchSchema)),
  user: Schema.optional(Schema.NullOr(GithubUserSchema)),
});

const GithubPullRequestEventSchema = Schema.Struct({
  action: Schema.String,
  changes: Schema.optional(Schema.NullOr(GithubChangesSchema)),
  pull_request: GithubPullRequestSchema,
  repository: GithubRepositorySchema,
  sender: Schema.optional(Schema.NullOr(GithubUserSchema)),
});

const GithubPullRequestReviewEventSchema = Schema.Struct({
  action: Schema.String,
  review: Schema.Struct({
    id: Schema.Union(Schema.Number, Schema.String),
    body: Schema.optional(Schema.NullOr(Schema.String)),
    state: Schema.String,
    submitted_at: Schema.optional(Schema.NullOr(Schema.String)),
    user: Schema.optional(Schema.NullOr(GithubUserSchema)),
  }),
  pull_request: GithubPullRequestSchema,
  repository: GithubRepositorySchema,
});

const GithubCommentSchema = Schema.Struct({
  id: Schema.Union(Schema.Number, Schema.String),
  body: Schema.String,
  created_at: Schema.String,
  updated_at: Schema.String,
  user: Schema.optional(Schema.NullOr(GithubUserSchema)),
  performed_via_github_app: Schema.optional(Schema.NullOr(GithubAppRefSchema)),
});

const GithubIssueCommentEventSchema = Schema.Struct({
  action: Schema.String,
  changes: Schema.optional(Schema.NullOr(GithubChangesSchema)),
  comment: GithubCommentSchema,
  issue: Schema.Struct({
    ...GithubPullRequestSchema.fields,
    pull_request: Schema.optional(Schema.NullOr(Schema.Struct({ html_url: Schema.String }))),
  }),
  repository: GithubRepositorySchema,
});

const GithubPullRequestReviewCommentEventSchema = Schema.Struct({
  action: Schema.String,
  changes: Schema.optional(Schema.NullOr(GithubChangesSchema)),
  comment: GithubCommentSchema,
  pull_request: GithubPullRequestSchema,
  repository: GithubRepositorySchema,
});

const GithubInstallationRefSchema = Schema.Struct({
  installation: Schema.Struct({ id: Schema.Union(Schema.Number, Schema.String) }),
});

const decodePullRequestEvent = Schema.decodeUnknownOption(GithubPullRequestEventSchema);
const decodePullRequestReviewEvent = Schema.decodeUnknownOption(GithubPullRequestReviewEventSchema);
const decodeIssueCommentEvent = Schema.decodeUnknownOption(GithubIssueCommentEventSchema);
const decodePullRequestReviewCommentEvent = Schema.decodeUnknownOption(
  GithubPullRequestReviewCommentEventSchema,
);
const decodeInstallationRef = Schema.decodeUnknownOption(GithubInstallationRefSchema);

type GithubPullRequest = typeof GithubPullRequestSchema.Type;
type GithubRepository = typeof GithubRepositorySchema.Type;
type GithubComment = typeof GithubCommentSchema.Type;
type GithubUser = typeof GithubUserSchema.Type;
type GithubChanges = typeof GithubChangesSchema.Type;

const addedBodyText = (changes: GithubChanges | null | undefined, current: string) =>
  Option.flatMap(Option.fromNullable(changes?.body), (change) =>
    connectorAddedText({ current, previous: change.from ?? "" }),
  );

interface GithubIssueCommentOptions {
  readonly comment: GithubComment;
  readonly body: string;
  readonly createdAt: string;
}

const githubIssueComment = ({ comment, body, createdAt }: GithubIssueCommentOptions) => {
  const app = Option.fromNullable(comment.performed_via_github_app);

  return connectorComment({
    author: connectorAuthor(comment.user),
    body,
    bot: comment.user?.type === GITHUB_BOT_TYPE || Option.isSome(app),
    botName: Option.getOrElse(
      Option.flatMap(app, ({ name, slug }) => Option.fromNullable(slug ?? name)),
      () => comment.user?.login,
    ),
    createdAt,
    id: String(comment.id),
  });
};

export interface GithubReviewCommentOptions {
  readonly body: string;
  readonly createdAt: string;
  readonly id: string;
  readonly user: GithubUser | null | undefined;
}

export const githubReviewComment = ({ body, createdAt, id, user }: GithubReviewCommentOptions) =>
  connectorComment({
    author: connectorAuthor(user),
    body,
    bot: user?.type === GITHUB_BOT_TYPE,
    botName: user?.login,
    createdAt,
    id,
  });

interface PullRequestBaseOptions {
  readonly action: string;
  readonly eventId: string;
  readonly pullRequest: GithubPullRequest;
  readonly repository: GithubRepository;
  readonly reviewBody?: string;
}

const pullRequestEvent = ({
  action,
  eventId,
  pullRequest,
  repository,
  reviewBody,
}: PullRequestBaseOptions): ConnectorMemoryEvent => ({
  provider: "github",
  externalRef: githubPullRequestRef({
    repositoryFullName: repository.full_name,
    number: pullRequest.number,
  }),
  eventId,
  action,
  title: pullRequest.title,
  body: pullRequest.body ?? "",
  comments: [],
  author: connectorAuthor(pullRequest.user),
  ...(pullRequest.user?.type === GITHUB_BOT_TYPE ? { bot: true } : {}),
  url: pullRequest.html_url,
  createdAt: pullRequest.created_at,
  updatedAt: pullRequest.updated_at,
  reintersectLinks: extractReintersectLinks({
    origin: appUrl,
    shareOrigin: shareUrl,
    texts: [pullRequest.body ?? "", reviewBody ?? ""],
  }),
  bodyLinks: connectorBodyLinks([pullRequest.body ?? ""]),
  github: {
    repositoryId: String(repository.id),
    repositoryFullName: repository.full_name,
    number: pullRequest.number,
    ...optionalField("draft", pullRequest.draft),
    ...optionalField("merged", pullRequest.merged),
    ...optionalField("baseRef", pullRequest.base?.ref),
    ...optionalField("headRef", pullRequest.head?.ref),
  },
});

interface CommentRevision {
  readonly eventId: string;
  readonly text: Option.Option<string>;
  readonly createdAt: string;
}

interface PullRequestCommentOptions {
  readonly comment: GithubComment;
  readonly pullRequest: GithubPullRequest;
  readonly repository: GithubRepository;
  readonly revision: CommentRevision;
}

const pullRequestCommentEvent = ({
  comment,
  pullRequest,
  repository,
  revision: { eventId, text, createdAt },
}: PullRequestCommentOptions) =>
  ({
    ...pullRequestEvent({ action: "commented", eventId, pullRequest, repository }),
    comments: Option.toArray(
      Option.map(text, (body) => githubIssueComment({ comment, body, createdAt })),
    ),
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: Option.toArray(text),
    }),
    bodyLinks: [],
  }) satisfies ConnectorMemoryEvent;

interface PullRequestEditOptions {
  readonly changes: GithubChanges | null | undefined;
  readonly pullRequest: GithubPullRequest;
  readonly sender: GithubUser | null | undefined;
}

const pullRequestEditComments = ({ changes, pullRequest, sender }: PullRequestEditOptions) =>
  Option.toArray(
    Option.map(addedBodyText(changes, pullRequest.body ?? ""), (body) =>
      connectorComment({
        author: connectorAuthor(sender),
        body,
        bot: sender?.type === GITHUB_BOT_TYPE,
        botName: sender?.login,
        createdAt: pullRequest.updated_at,
        id: `edit:${pullRequest.updated_at}`,
      }),
    ),
  );

interface PullRequestAction {
  readonly name: string;
  readonly eventId: string;
}

const pullRequestAction = (
  action: string,
  pullRequest: { readonly merged?: boolean | null; readonly updated_at: string },
) => {
  if (action === "opened")
    return Option.some<PullRequestAction>({ name: "opened", eventId: "opened" });
  if (action === "edited") {
    return Option.some<PullRequestAction>({
      name: "updated",
      eventId: `edited:${pullRequest.updated_at}`,
    });
  }
  if (action !== "closed") return Option.none<PullRequestAction>();

  const name = pullRequest.merged === true ? "merged" : "closed";

  return Option.some<PullRequestAction>({ name, eventId: name });
};

interface CommentRevisionOptions {
  readonly action: string;
  readonly changes: GithubChanges | null | undefined;
  readonly comment: GithubComment;
}

const commentRevision = ({ action, changes, comment }: CommentRevisionOptions) => {
  if (action === "created") {
    return Option.some<CommentRevision>({
      eventId: `comment:${String(comment.id)}`,
      text: Option.some(comment.body),
      createdAt: comment.created_at,
    });
  }
  if (action !== "edited") return Option.none<CommentRevision>();

  return Option.some<CommentRevision>({
    eventId: `comment:${String(comment.id)}:edited:${comment.updated_at}`,
    text: addedBodyText(changes, comment.body),
    createdAt: comment.updated_at,
  });
};

const mapPullRequest = (payload: unknown) =>
  Option.flatMap(
    decodePullRequestEvent(payload),
    ({ action, changes, pull_request: pullRequest, repository, sender }) =>
      Option.map(
        pullRequestAction(action, pullRequest),
        ({ name, eventId }): ConnectorMemoryEvent => ({
          ...pullRequestEvent({ action: name, eventId, pullRequest, repository }),
          comments:
            name === "updated" ? pullRequestEditComments({ changes, pullRequest, sender }) : [],
        }),
      ),
  );

const mapPullRequestReview = (payload: unknown) =>
  Option.flatMap(
    decodePullRequestReviewEvent(payload),
    ({ action, pull_request: pullRequest, repository, review }) => {
      if (action !== "submitted") return Option.none<ConnectorMemoryEvent>();

      const body = (review.body ?? "").trim();
      const base = pullRequestEvent({
        action: "review_submitted",
        eventId: `review:${String(review.id)}`,
        pullRequest,
        repository,
        reviewBody: review.body ?? "",
      });

      return Option.some({
        ...base,
        comments:
          body.length > 0
            ? [
                githubReviewComment({
                  body,
                  createdAt: review.submitted_at ?? pullRequest.updated_at,
                  id: String(review.id),
                  user: review.user,
                }),
              ]
            : [],
      });
    },
  );

const mapIssueComment = (payload: unknown) =>
  Option.flatMap(
    decodeIssueCommentEvent(payload),
    ({ action, changes, comment, issue, repository }) =>
      Option.flatMap(Option.fromNullable(issue.pull_request), () =>
        Option.map(commentRevision({ action, changes, comment }), (revision) =>
          pullRequestCommentEvent({ comment, pullRequest: issue, repository, revision }),
        ),
      ),
  );

const mapPullRequestReviewComment = (payload: unknown) =>
  Option.flatMap(
    Option.filter(
      decodePullRequestReviewCommentEvent(payload),
      ({ action }) => action === "edited",
    ),
    ({ action, changes, comment, pull_request: pullRequest, repository }) =>
      Option.map(commentRevision({ action, changes, comment }), (revision) =>
        pullRequestCommentEvent({ comment, pullRequest, repository, revision }),
      ),
  );

export interface GithubConnectorEventOptions {
  readonly event: string;
  readonly payload: unknown;
}

export const mapGithubConnectorEvent = ({ event, payload }: GithubConnectorEventOptions) => {
  if (event === "pull_request") return mapPullRequest(payload);
  if (event === "pull_request_review") return mapPullRequestReview(payload);
  if (event === "issue_comment") return mapIssueComment(payload);
  if (event === "pull_request_review_comment") return mapPullRequestReviewComment(payload);

  return Option.none<ConnectorMemoryEvent>();
};

export const githubInstallationId = (payload: unknown) =>
  Option.map(decodeInstallationRef(payload), ({ installation }) => String(installation.id));
