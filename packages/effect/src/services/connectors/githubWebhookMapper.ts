import type { ConnectorMemoryEvent } from "#schema/connectorEvents";
import { Option, Schema } from "effect";
import { githubPullRequestRef } from "#schema/connectorEvents";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { connectorAuthor, optionalField } from "./authors";
import { connectorBodyLinks, connectorComment } from "./comments";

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
  pull_request: GithubPullRequestSchema,
  repository: GithubRepositorySchema,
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
  comment: GithubCommentSchema,
  issue: Schema.Struct({
    ...GithubPullRequestSchema.fields,
    pull_request: Schema.optional(Schema.NullOr(Schema.Struct({ html_url: Schema.String }))),
  }),
  repository: GithubRepositorySchema,
});

const GithubPullRequestReviewCommentEventSchema = Schema.Struct({
  action: Schema.String,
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

const githubIssueComment = (comment: GithubComment) => {
  const app = Option.fromNullable(comment.performed_via_github_app);

  return connectorComment({
    author: connectorAuthor(comment.user),
    body: comment.body,
    bot: comment.user?.type === GITHUB_BOT_TYPE || Option.isSome(app),
    botName: Option.getOrElse(
      Option.flatMap(app, ({ name, slug }) => Option.fromNullable(slug ?? name)),
      () => comment.user?.login,
    ),
    createdAt: comment.created_at,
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

interface PullRequestCommentOptions {
  readonly comment: GithubComment;
  readonly eventId: string;
  readonly pullRequest: GithubPullRequest;
  readonly repository: GithubRepository;
}

const pullRequestCommentEvent = ({
  comment,
  eventId,
  pullRequest,
  repository,
}: PullRequestCommentOptions) =>
  ({
    ...pullRequestEvent({ action: "commented", eventId, pullRequest, repository }),
    comments: [githubIssueComment(comment)],
    reintersectLinks: extractReintersectLinks({
      origin: appUrl,
      shareOrigin: shareUrl,
      texts: [comment.body],
    }),
    bodyLinks: [],
  }) satisfies ConnectorMemoryEvent;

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

const commentEventId = (action: string, comment: GithubComment) => {
  if (action === "created") return Option.some(`comment:${String(comment.id)}`);
  if (action !== "edited") return Option.none<string>();

  return Option.some(`comment:${String(comment.id)}:edited:${comment.updated_at}`);
};

const mapPullRequest = (payload: unknown) =>
  Option.flatMap(
    decodePullRequestEvent(payload),
    ({ action, pull_request: pullRequest, repository }) =>
      Option.map(pullRequestAction(action, pullRequest), ({ name, eventId }) =>
        pullRequestEvent({ action: name, eventId, pullRequest, repository }),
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
  Option.flatMap(decodeIssueCommentEvent(payload), ({ action, comment, issue, repository }) =>
    Option.flatMap(Option.fromNullable(issue.pull_request), () =>
      Option.map(commentEventId(action, comment), (eventId) =>
        pullRequestCommentEvent({ comment, eventId, pullRequest: issue, repository }),
      ),
    ),
  );

const mapPullRequestReviewComment = (payload: unknown) =>
  Option.flatMap(
    Option.filter(
      decodePullRequestReviewCommentEvent(payload),
      ({ action }) => action === "edited",
    ),
    ({ action, comment, pull_request: pullRequest, repository }) =>
      Option.map(commentEventId(action, comment), (eventId) =>
        pullRequestCommentEvent({ comment, eventId, pullRequest, repository }),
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
