import { Schema } from "effect";

const OptionalText = Schema.optional(Schema.NullOr(Schema.String));

const GithubUserSchema = Schema.Struct({ login: Schema.String });

const OptionalUser = Schema.optional(Schema.NullOr(GithubUserSchema));

const GithubRepositorySchema = Schema.Struct({
  full_name: Schema.String,
  default_branch: Schema.optional(Schema.String),
});

const GithubEventBase = {
  action: Schema.optional(Schema.String),
  repository: GithubRepositorySchema,
  sender: GithubUserSchema,
};

const GithubPullRequestRefSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  html_url: Schema.String,
});

const GithubIssueSchema = Schema.Struct({
  ...GithubPullRequestRefSchema.fields,
  body: OptionalText,
});

export const GithubActionSchema = Schema.Struct({ action: Schema.optional(Schema.String) });

export const GithubPullRequestEventSchema = Schema.Struct({
  ...GithubEventBase,
  pull_request: Schema.Struct({
    ...GithubIssueSchema.fields,
    merged: Schema.optional(Schema.NullOr(Schema.Boolean)),
    merged_by: OptionalUser,
    head: Schema.Struct({ ref: Schema.String }),
    base: Schema.Struct({ ref: Schema.String }),
  }),
  requested_reviewer: OptionalUser,
  requested_team: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.String }))),
});

export const GithubPullRequestReviewEventSchema = Schema.Struct({
  ...GithubEventBase,
  pull_request: GithubPullRequestRefSchema,
  review: Schema.Struct({
    state: Schema.String,
    body: OptionalText,
    html_url: Schema.String,
    user: OptionalUser,
  }),
});

export const GithubIssuesEventSchema = Schema.Struct({
  ...GithubEventBase,
  issue: GithubIssueSchema,
});

export const GithubIssueCommentEventSchema = Schema.Struct({
  ...GithubEventBase,
  issue: GithubIssueSchema,
  comment: Schema.Struct({ body: OptionalText, html_url: Schema.String, user: OptionalUser }),
});

export const GithubReleaseEventSchema = Schema.Struct({
  ...GithubEventBase,
  release: Schema.Struct({
    tag_name: Schema.String,
    name: OptionalText,
    body: OptionalText,
    html_url: Schema.String,
    author: OptionalUser,
  }),
});

export const GithubWorkflowRunEventSchema = Schema.Struct({
  ...GithubEventBase,
  workflow_run: Schema.Struct({
    name: OptionalText,
    conclusion: OptionalText,
    run_number: Schema.Number,
    html_url: Schema.String,
    head_sha: Schema.String,
    head_branch: OptionalText,
    actor: OptionalUser,
  }),
  workflow: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.String }))),
});

export const GithubPushEventSchema = Schema.Struct({
  ...GithubEventBase,
  ref: Schema.String,
  commits: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      url: Schema.String,
      message: Schema.String,
      author: Schema.Struct({ name: Schema.String }),
    }),
  ),
});
