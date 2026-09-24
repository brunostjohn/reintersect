import type { WorkspaceAuthorizeUrlOptions } from "#services/workspaceIntegrations/adapters/adapterInterface";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Effect, Option, type Schema } from "effect";
import {
  LinearCommentMutationSchema,
  LinearOrganizationSchema,
  LinearTeamsSchema,
} from "#schema/integrations";
import {
  LINEAR_AUTHORIZE_URL,
  LINEAR_CLIENT_ID_KEY,
  LINEAR_CLIENT_SECRET_KEY,
  LINEAR_GRAPHQL_URL,
  LINEAR_SCOPES,
} from "#services/integrations/adapters/linear/constants";
import {
  graphqlRejected,
  readOAuthClient,
  wrapRequestEffectErrors,
} from "#services/integrations/adapters/utils";
import { authorizeUrlFailure } from "#services/integrations/failures";

const LINEAR_ORGANIZATION_QUERY = "query { organization { id name } }";

const LINEAR_TEAMS_QUERY = "query { teams(first: 250) { nodes { id key name color icon } } }";

const LINEAR_COMMENT_CREATE_MUTATION =
  "mutation($issueId: String!, $body: String!) { commentCreate(input: { issueId: $issueId, body: $body }) { success comment { id url } } }";

const LINEAR_COMMENT_UPDATE_MUTATION =
  "mutation($id: String!, $body: String!) { commentUpdate(id: $id, input: { body: $body }) { success comment { id url } } }";

interface LinearGraphqlBody {
  readonly query: string;
  readonly variables?: Record<string, string | undefined>;
}

const linearGraphqlRequest = (accessToken: string, body: LinearGraphqlBody) =>
  HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
    HttpClientRequest.setHeaders({
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    }),
    HttpClientRequest.bodyUnsafeJson(body),
  );

interface LinearGraphqlResponse<A> {
  readonly data?: A | null | undefined;
  readonly errors?: ReadonlyArray<{ readonly message: string }> | undefined;
}

export const linearGraphqlData = <A, I>(
  schema: Schema.Schema<LinearGraphqlResponse<A>, I>,
  operation: string,
  accessToken: string,
  body: LinearGraphqlBody,
) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const { data, errors } = yield* client
      .execute(linearGraphqlRequest(accessToken, body))
      .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(schema)), wrapRequestEffectErrors);

    const messages = (errors ?? []).map((error) => error.message);

    return yield* Option.match(
      Option.fromNullable(data).pipe(Option.filter(() => messages.length === 0)),
      {
        onNone: () => Effect.fail(graphqlRejected(operation, messages)),
        onSome: Effect.succeed,
      },
    );
  });

interface LinearCommentMutationOptions {
  readonly accessToken: string;
  readonly operation: "commentCreate" | "commentUpdate";
  readonly query: string;
  readonly variables: Record<string, string>;
}

const runLinearCommentMutation = Effect.fn("workspaceIntegrations.linearApp.commentMutation")(
  function* ({ accessToken, operation, query, variables }: LinearCommentMutationOptions) {
    const data = yield* linearGraphqlData(LinearCommentMutationSchema, operation, accessToken, {
      query,
      variables,
    });

    const comment = Option.fromNullable(data[operation]).pipe(
      Option.filter((payload) => payload.success),
      Option.map((payload) => ({ id: payload.comment.id, url: payload.comment.url })),
    );

    return yield* Option.match(comment, {
      onNone: () => Effect.fail(graphqlRejected(operation, [])),
      onSome: Effect.succeed,
    });
  },
);

export const buildLinearAppAuthorizeUrl = Effect.fn(
  "workspaceIntegrations.linearApp.buildAuthorizeUrl",
)(function* ({ state, redirectUri }: WorkspaceAuthorizeUrlOptions) {
  const { clientId } = yield* readOAuthClient(LINEAR_CLIENT_ID_KEY, LINEAR_CLIENT_SECRET_KEY);

  const params = UrlParams.fromInput({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: LINEAR_SCOPES,
    state,
    actor: "app",
    prompt: "consent",
  });

  return yield* UrlParams.makeUrl(LINEAR_AUTHORIZE_URL, params, Option.none()).pipe(
    Effect.mapError(authorizeUrlFailure),
  );
});

export const readLinearOrganization = Effect.fn("workspaceIntegrations.linearApp.readOrganization")(
  function* (accessToken: string) {
    const client = yield* HttpClient.HttpClient;

    const { data } = yield* client
      .execute(linearGraphqlRequest(accessToken, { query: LINEAR_ORGANIZATION_QUERY }))
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(LinearOrganizationSchema)),
        wrapRequestEffectErrors,
      );

    return {
      accountExternalId: data.organization.id,
      accountLabel: data.organization.name ?? null,
    };
  },
);

export const readLinearTeams = Effect.fn("workspaceIntegrations.linearApp.readTeams")(function* (
  accessToken: string,
) {
  const { teams } = yield* linearGraphqlData(LinearTeamsSchema, "teams", accessToken, {
    query: LINEAR_TEAMS_QUERY,
  });

  return teams.nodes;
});

export interface CreateLinearCommentOptions {
  readonly accessToken: string;
  readonly issueId: string;
  readonly body: string;
}

export const createLinearComment = Effect.fn("workspaceIntegrations.linearApp.createComment")(
  ({ accessToken, issueId, body }: CreateLinearCommentOptions) =>
    runLinearCommentMutation({
      accessToken,
      operation: "commentCreate",
      query: LINEAR_COMMENT_CREATE_MUTATION,
      variables: { issueId, body },
    }),
);

export interface UpdateLinearCommentOptions {
  readonly accessToken: string;
  readonly commentId: string;
  readonly body: string;
}

export const updateLinearComment = Effect.fn("workspaceIntegrations.linearApp.updateComment")(
  ({ accessToken, commentId, body }: UpdateLinearCommentOptions) =>
    runLinearCommentMutation({
      accessToken,
      operation: "commentUpdate",
      query: LINEAR_COMMENT_UPDATE_MUTATION,
      variables: { id: commentId, body },
    }),
);
