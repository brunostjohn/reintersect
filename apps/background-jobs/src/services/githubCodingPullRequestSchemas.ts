import { Array, Schema } from "effect";

export const GithubUserSchema = Schema.Struct({
  id: Schema.Number,
  login: Schema.String,
  avatar_url: Schema.optional(Schema.String),
});

export const PullRequestSchema = Schema.Struct({
  number: Schema.Number,
  node_id: Schema.optional(Schema.String),
  title: Schema.String,
  html_url: Schema.String,
  draft: Schema.Boolean,
  state: Schema.String,
  merged: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  user: Schema.optional(GithubUserSchema),
  head: Schema.Struct({
    ref: Schema.String,
    sha: Schema.String,
    label: Schema.optional(Schema.String),
    repo: Schema.optional(Schema.NullOr(Schema.Struct({ full_name: Schema.String }))),
  }),
  base: Schema.Struct({ ref: Schema.String }),
});

export type GithubPullRequest = Schema.Schema.Type<typeof PullRequestSchema>;

export type GithubUser = Schema.Schema.Type<typeof GithubUserSchema>;

export const PullRequestsSchema = Schema.Array(PullRequestSchema);

export const GithubAppSchema = Schema.Struct({ id: Schema.Number, slug: Schema.String });

export const GithubBotSchema = Schema.Struct({ id: Schema.Number, login: Schema.String });

export const PullRequestDetailSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  html_url: Schema.String,
  draft: Schema.Boolean,
  state: Schema.String,
  user: Schema.optional(GithubUserSchema),
  merged: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  mergeable: Schema.optional(Schema.NullOr(Schema.Boolean)),
  mergeable_state: Schema.optional(Schema.String),
  updated_at: Schema.String,
  head: Schema.Struct({ ref: Schema.String, sha: Schema.String }),
});

export const CheckRunsSchema = Schema.Struct({
  check_runs: Schema.Array(
    Schema.Struct({
      id: Schema.Number,
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      details_url: Schema.optional(Schema.NullOr(Schema.String)),
      output: Schema.optional(
        Schema.Struct({
          title: Schema.optional(Schema.NullOr(Schema.String)),
          summary: Schema.optional(Schema.NullOr(Schema.String)),
        }),
      ),
    }),
  ),
});

export const CheckRunAnnotationsSchema = Schema.Array(
  Schema.Struct({
    path: Schema.String,
    start_line: Schema.Number,
    end_line: Schema.Number,
    annotation_level: Schema.NullOr(Schema.String),
    message: Schema.NullOr(Schema.String),
    title: Schema.optional(Schema.NullOr(Schema.String)),
  }),
);

export const CombinedStatusSchema = Schema.Struct({
  statuses: Schema.Array(
    Schema.Struct({
      context: Schema.String,
      state: Schema.String,
      target_url: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

export const ReviewsSchema = Schema.Array(
  Schema.Struct({
    user: Schema.NullOr(Schema.Struct({ login: Schema.String })),
    state: Schema.String,
    submitted_at: Schema.optional(Schema.String),
    body: Schema.optional(Schema.NullOr(Schema.String)),
    html_url: Schema.optional(Schema.String),
  }),
);

export const ReviewCommentsSchema = Schema.Array(
  Schema.Struct({
    id: Schema.Number,
    body: Schema.String,
    path: Schema.String,
    line: Schema.optional(Schema.NullOr(Schema.Number)),
    user: Schema.NullOr(Schema.Struct({ login: Schema.String })),
    in_reply_to_id: Schema.optional(Schema.Number),
    html_url: Schema.String,
    created_at: Schema.String,
  }),
);

export const FAILING_CHECK_LIMIT = 20;

export const LATEST_REVIEW_LIMIT = 10;

export const REVIEW_COMMENT_PAGE = 100;

export const ANNOTATION_LIMIT = 10;

export const LATEST_REVIEW_COMMENT_LIMIT = 20;

export const BODY_CHAR_LIMIT = 1000;

export const ANNOTATION_MESSAGE_CHAR_LIMIT = 500;

export const clipText = (value: string | null | undefined, limit: number) => {
  if (value === null || value === undefined || value === "") return undefined;

  const points = Array.fromIterable(value);

  return points.length > limit ? `${points.slice(0, limit).join("")}…` : value;
};

const SUCCESSFUL_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

export type CheckState = "success" | "failure" | "pending";

export const checkRunState = (status: string, conclusion: string | null): CheckState => {
  if (status !== "completed") return "pending";

  return conclusion !== null && SUCCESSFUL_CONCLUSIONS.has(conclusion) ? "success" : "failure";
};

export const commitStatusState = (state: string): CheckState => {
  if (state === "success") return "success";
  if (state === "pending") return "pending";

  return "failure";
};

const GITHUB_BOT_SUFFIX = "[bot]";

const githubDisplayName = (login: string) => {
  if (!login.endsWith(GITHUB_BOT_SUFFIX)) return login;

  const app = login.slice(0, -GITHUB_BOT_SUFFIX.length);

  return `${app.slice(0, 1).toUpperCase()}${app.slice(1)}`;
};

export const githubAuthor = (user: GithubUser | undefined) =>
  user === undefined
    ? undefined
    : { login: user.login, name: githubDisplayName(user.login), avatarUrl: user.avatar_url };

export const pullRequestState = (merged: boolean, state: string) => {
  if (merged) return "merged" as const;

  return state === "open" ? ("open" as const) : ("closed" as const);
};
