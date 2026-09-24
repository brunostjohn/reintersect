import { Effect, Redacted, Schema } from "effect";
import { linearGraphqlData } from "#services/workspaceIntegrations/adapters/linear/app";

const LINEAR_HISTORY_PAGE_SIZE = 50;

const LINEAR_HISTORY_COMMENT_PAGE_SIZE = 50;

const LINEAR_TEAM_ISSUES_QUERY = `query($teamId: ID!, $since: DateTimeOrDuration!, $after: String) {
  issues(
    filter: { team: { id: { eq: $teamId } }, updatedAt: { gte: $since } }
    first: ${LINEAR_HISTORY_PAGE_SIZE}
    after: $after
  ) {
    nodes {
      id
      identifier
      title
      description
      url
      createdAt
      updatedAt
      priority
      creator { name email avatarUrl }
      assignee { name email }
      team { id key }
      state { name type color }
      labels { nodes { name } }
      comments(first: ${LINEAR_HISTORY_COMMENT_PAGE_SIZE}) {
        nodes { id body createdAt user { name email } botActor { name type } }
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

const LinearHistoryPersonSchema = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.optional(Schema.NullOr(Schema.String)),
  avatarUrl: Schema.optional(Schema.NullOr(Schema.String)),
});

const LinearHistoryBotActorSchema = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  type: Schema.optional(Schema.NullOr(Schema.String)),
});

const LinearHistoryCommentSchema = Schema.Struct({
  id: Schema.String,
  body: Schema.String,
  createdAt: Schema.String,
  user: Schema.optional(Schema.NullOr(LinearHistoryPersonSchema)),
  botActor: Schema.optional(Schema.NullOr(LinearHistoryBotActorSchema)),
});

const LinearHistoryIssueSchema = Schema.Struct({
  id: Schema.String,
  identifier: Schema.String,
  title: Schema.String,
  description: Schema.optional(Schema.NullOr(Schema.String)),
  url: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  priority: Schema.optional(Schema.NullOr(Schema.Number)),
  creator: Schema.optional(Schema.NullOr(LinearHistoryPersonSchema)),
  assignee: Schema.optional(Schema.NullOr(LinearHistoryPersonSchema)),
  team: Schema.Struct({ id: Schema.String, key: Schema.optional(Schema.NullOr(Schema.String)) }),
  state: Schema.Struct({
    name: Schema.String,
    type: Schema.optional(Schema.NullOr(Schema.String)),
    color: Schema.optional(Schema.NullOr(Schema.String)),
  }),
  labels: Schema.optional(
    Schema.NullOr(Schema.Struct({ nodes: Schema.Array(Schema.Struct({ name: Schema.String })) })),
  ),
  comments: Schema.Struct({ nodes: Schema.Array(LinearHistoryCommentSchema) }),
});

const LinearTeamIssuesSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        issues: Schema.Struct({
          nodes: Schema.Array(LinearHistoryIssueSchema),
          pageInfo: Schema.Struct({
            hasNextPage: Schema.Boolean,
            endCursor: Schema.NullOr(Schema.String),
          }),
        }),
      }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});

export interface ListLinearTeamIssuesSinceOptions {
  readonly accessToken: Redacted.Redacted<string>;
  readonly teamId: string;
  readonly since: Date;
  readonly after?: string;
}

export const listLinearTeamIssuesSince = Effect.fn(
  "workspaceIntegrations.linearApp.listTeamIssuesSince",
)(function* ({ accessToken, teamId, since, after }: ListLinearTeamIssuesSinceOptions) {
  const { issues } = yield* linearGraphqlData(
    LinearTeamIssuesSchema,
    "issues",
    Redacted.value(accessToken),
    {
      query: LINEAR_TEAM_ISSUES_QUERY,
      variables: { teamId, since: since.toISOString(), after },
    },
  );

  return { issues: issues.nodes, pageInfo: issues.pageInfo };
});
