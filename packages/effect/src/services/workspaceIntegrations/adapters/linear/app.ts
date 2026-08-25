import type { WorkspaceAuthorizeUrlOptions } from "#services/workspaceIntegrations/adapters/adapterInterface";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Effect, Option } from "effect";
import { LinearOrganizationSchema } from "#schema/integrations";
import {
  LINEAR_AUTHORIZE_URL,
  LINEAR_CLIENT_ID_KEY,
  LINEAR_CLIENT_SECRET_KEY,
  LINEAR_GRAPHQL_URL,
  LINEAR_SCOPES,
} from "#services/integrations/adapters/linear/constants";
import { readOAuthClient, wrapRequestEffectErrors } from "#services/integrations/adapters/utils";
import { authorizeUrlFailure } from "#services/integrations/failures";

const LINEAR_ORGANIZATION_QUERY = "query { organization { id name } }";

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

    const request = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyUnsafeJson({ query: LINEAR_ORGANIZATION_QUERY }),
    );

    const { data } = yield* client
      .execute(request)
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
