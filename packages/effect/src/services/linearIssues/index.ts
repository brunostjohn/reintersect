import type { ResolveLinearIssueOptions, SearchLinearIssuesOptions } from "./types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Redacted, Schema } from "effect";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceUnavailable,
  LinearIssueSearchCursor,
  LinearIssueSearchQuery,
  parseExternalReferenceIdentifier,
  parseLinearReferenceUrl,
} from "#schema/externalReferences/index";
import { LINEAR_GRAPHQL_URL } from "#services/integrations/adapters/linear/constants";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import {
  LINEAR_ASSIGNEE_QUERY,
  LinearAssigneeResponse,
  readLinearAssigneeId,
  readLinearAssigneeMembership,
} from "./assignee";
import { readLinearHttpResponse } from "./http";
import { LinearIssueResponse, parseLinearIssueUrl, readLinearIssueDetails } from "./response";
import {
  LinearSearchResponse,
  readLinearExactSearchResults,
  readLinearSearchResults,
} from "./search";

const ISSUE_FIELDS = `identifier previousIdentifiers url title description priorityLabel priority updatedAt archivedAt trashed
  state { id name type color }
  assignee { id name }
  project { name }
  team { name }
  `;

const ISSUE_QUERY = `query ExternalReference($id: String!) {
  organization { id }
  issue(id: $id) {
    ${ISSUE_FIELDS}
  }
}`;

const SEARCH_QUERY = `query ExternalReferenceSearch($filter: IssueFilter!, $after: String) {
  organization { id }
  issues(first: 20, orderBy: updatedAt, filter: $filter, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ${ISSUE_FIELDS}
    }
  }
}`;

const linearReadErrors = {
  RequestError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to reach Linear" })),
  ResponseError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read Linear response" })),
  ParseError: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read Linear response" })),
  TimeoutException: () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Linear request timed out" })),
};

export class LinearIssues extends Effect.Service<LinearIssues>()("LinearIssues", {
  effect: Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient;
    const db = yield* PrismaService;
    const integrations = yield* WorkspaceIntegrations;

    const client = httpClient.pipe(
      HttpClient.transformResponse(Effect.flatMap(readLinearHttpResponse)),
    );

    const readConnection = Effect.fn("LinearIssues.readConnection")(function* (orgId: string) {
      yield* integrations.ensureFreshForOrg({ orgId, providers: ["Linear"] });

      const integration = yield* db.workspaceIntegration
        .findUnique({
          where: { organizationId_provider: { organizationId: orgId, provider: "Linear" } },
          include: { linearProviderSpecifics: true },
        })
        .pipe(
          Effect.mapError(
            () =>
              new ExternalReferenceUnavailable({
                message: "Unable to read workspace connection",
              }),
          ),
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new ExternalReferenceDisconnected({
                message: "Connect Linear to this workspace",
              }),
            ),
          ),
        );
      const auth = integration.linearProviderSpecifics;
      const now = yield* Clock.currentTimeMillis;

      if (
        integration.status !== "Active" ||
        !auth ||
        auth.revokedAt ||
        !integration.accountExternalId
      ) {
        return yield* new ExternalReferenceDisconnected({
          message: "Reconnect Linear to this workspace",
        });
      }
      if (auth.expiresAt && auth.expiresAt.getTime() <= now) {
        return yield* new ExternalReferenceUnavailable({
          message: "Linear connection is refreshing; try again",
        });
      }

      return {
        token: Redacted.make(auth.accessToken),
        accountExternalId: integration.accountExternalId,
      };
    });

    const resolve = Effect.fn("LinearIssues.resolve")(
      function* ({ orgId, target }: ResolveLinearIssueOptions) {
        const requestedUrl = target.url ? yield* parseLinearIssueUrl(target.url) : null;
        const identifier = target.identifier.toUpperCase();

        if (requestedUrl && requestedUrl.identifier !== identifier) {
          return yield* new ExternalReferenceInvalidTarget({
            message: "Issue identifier does not match URL",
          });
        }

        const { token, accountExternalId } = yield* readConnection(orgId);
        const request = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
          HttpClientRequest.bearerToken(token),
          HttpClientRequest.bodyUnsafeJson({ query: ISSUE_QUERY, variables: { id: identifier } }),
        );
        const body = yield* client
          .execute(request)
          .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearIssueResponse)));

        return yield* readLinearIssueDetails({
          response: body,
          accountExternalId,
          target,
        });
      },
      Effect.timeout("10 seconds"),
      Effect.catchTags(linearReadErrors),
    );

    return {
      resolve,
      search: Effect.fn("LinearIssues.search")(
        function* ({ orgId, query, filter, memberId, cursor }: SearchLinearIssuesOptions) {
          const term = yield* Schema.decodeUnknown(LinearIssueSearchQuery)(query);

          const after = yield* Schema.decodeUnknown(Schema.UndefinedOr(LinearIssueSearchCursor))(
            cursor,
          );

          const urlTarget = parseLinearReferenceUrl(term);
          const target = urlTarget ?? parseExternalReferenceIdentifier(term);

          if (/^[a-z][a-z0-9+.-]*:\/\//i.test(term) && !urlTarget)
            return yield* new ExternalReferenceInvalidTarget({
              message: "Expected a Linear issue URL",
            });

          const issueNumber = target?.identifier.split("-")[1];

          if (target && !Number.isSafeInteger(Number(issueNumber)))
            return yield* new ExternalReferenceInvalidTarget({ message: "Invalid issue number" });

          const assigneeId = yield* Effect.if(filter === "assigned", {
            onTrue: () =>
              readLinearAssigneeId({ orgId, memberId }).pipe(
                Effect.provideService(PrismaService, db),
              ),
            onFalse: () => Effect.succeed(null),
          });

          const queryFilter = { ...(term && { title: { containsIgnoreCase: term } }) };
          const scopeFilter = {
            ...(filter === "assigned" && { assignee: { id: { eq: assigneeId } } }),
            ...(filter === "active" && {
              state: { type: { in: ["triage", "unstarted", "started"] } },
            }),
          };

          const { token, accountExternalId } = yield* readConnection(orgId);
          const request = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
            HttpClientRequest.bearerToken(token),
          );

          if (assigneeId) {
            const membership = yield* client
              .execute(
                request.pipe(
                  HttpClientRequest.bodyUnsafeJson({
                    query: LINEAR_ASSIGNEE_QUERY,
                    variables: { filter: { id: { eq: assigneeId } } },
                  }),
                ),
              )
              .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearAssigneeResponse)));

            yield* readLinearAssigneeMembership({
              response: membership,
              accountExternalId,
              assigneeId,
            });
          }

          if (target) {
            const response = yield* client
              .execute(
                request.pipe(
                  HttpClientRequest.bodyUnsafeJson({
                    query: ISSUE_QUERY,
                    variables: { id: target.identifier },
                  }),
                ),
              )
              .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearIssueResponse)));

            return yield* readLinearExactSearchResults({
              response,
              accountExternalId,
              target,
              filter,
              assigneeId,
            });
          }

          const response = yield* client
            .execute(
              request.pipe(
                HttpClientRequest.bodyUnsafeJson({
                  query: SEARCH_QUERY,
                  variables: {
                    filter: { ...queryFilter, ...scopeFilter },
                    ...(after && { after }),
                  },
                }),
              ),
            )
            .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearSearchResponse)));

          return yield* readLinearSearchResults({ response, accountExternalId, target: urlTarget });
        },
        Effect.timeout("10 seconds"),
        Effect.catchTags(linearReadErrors),
      ),
    };
  }),
}) {}
