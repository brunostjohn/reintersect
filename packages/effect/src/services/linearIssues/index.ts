import type {
  ReadLinearIssueMaterialOptions,
  ResolveLinearCycleOptions,
  ResolveLinearIssueOptions,
  ResolveLinearProjectOptions,
  SearchLinearIssuesOptions,
} from "./types";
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
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { LINEAR_GRAPHQL_URL } from "#services/integrations/adapters/linear/constants";
import { openIntegrationSecrets } from "#services/integrations/secrets";
import { WorkspaceIntegrations } from "#services/workspaceIntegrations/context";
import {
  LINEAR_ASSIGNEE_QUERY,
  LinearAssigneeResponse,
  readLinearAssigneeId,
  readLinearAssigneeMembership,
} from "./assignee";
import {
  LINEAR_CYCLE_QUERY,
  LINEAR_PROJECT_QUERY,
  LINEAR_TEAM_CYCLE_QUERY,
  LinearCycleResponse,
  LinearProjectResponse,
  LinearTeamCycleResponse,
  parseLinearCycleIdentity,
  readLinearCycleDetails,
  readLinearProjectDetails,
  readLinearTeamCycleDetails,
} from "./entities";
import { LINEAR_RECONNECT_MESSAGE } from "./errors";
import { readLinearHttpResponse } from "./http";
import { LINEAR_MATERIAL_QUERY, LinearMaterialResponse, readLinearIssueMaterial } from "./material";
import { LinearIssueResponse, parseLinearIssueUrl, readLinearIssueDetails } from "./response";
import {
  LinearSearchResponse,
  readLinearExactSearchResults,
  readLinearSearchResults,
} from "./search";
import { LINEAR_LABEL_LIMIT, LinearEntityIdInput } from "./values";

const ISSUE_FIELDS = `identifier previousIdentifiers url title description priorityLabel priority createdAt updatedAt archivedAt trashed estimate dueDate
  state { id name type color }
  assignee { id name }
  creator { id name avatarUrl }
  parent { identifier }
  project { id name url }
  cycle { id name number startsAt endsAt }
  labels(first: ${LINEAR_LABEL_LIMIT}) { nodes { id name color } }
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

const MATERIAL_BUDGET = "30 seconds";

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
    const secrets = yield* AppSecretsEncryption;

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
        integration.refreshFailedAt !== null ||
        !auth ||
        auth.revokedAt ||
        !integration.accountExternalId
      ) {
        return yield* new ExternalReferenceDisconnected({ message: LINEAR_RECONNECT_MESSAGE });
      }
      if (auth.expiresAt && auth.expiresAt.getTime() <= now) {
        return yield* new ExternalReferenceUnavailable({
          message: "Linear connection is refreshing; try again",
        });
      }

      const { accessToken } = yield* openIntegrationSecrets(
        { tier: "workspace", ownerId: orgId, provider: "Linear" },
        { accessToken: auth.accessToken },
      ).pipe(Effect.provideService(AppSecretsEncryption, secrets));

      return {
        token: Redacted.make(accessToken),
        accountExternalId: integration.accountExternalId,
      };
    });

    const readEntityId = Effect.fn("LinearIssues.readEntityId")(function* (value: string) {
      return yield* Schema.decodeUnknown(LinearEntityIdInput)(value).pipe(
        Effect.catchTag("ParseError", () =>
          Effect.fail(new ExternalReferenceInvalidTarget({ message: "Invalid Linear identifier" })),
        ),
      );
    });

    const resolveProject = Effect.fn("LinearIssues.resolveProject")(
      function* ({ orgId, id }: ResolveLinearProjectOptions) {
        const projectId = yield* readEntityId(id);
        const { token, accountExternalId } = yield* readConnection(orgId);
        const request = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
          HttpClientRequest.bearerToken(token),
          HttpClientRequest.bodyUnsafeJson({
            query: LINEAR_PROJECT_QUERY,
            variables: { id: projectId },
          }),
        );
        const body = yield* client
          .execute(request)
          .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearProjectResponse)));

        return yield* readLinearProjectDetails({ response: body, accountExternalId });
      },
      Effect.timeout("10 seconds"),
      Effect.catchTags(linearReadErrors),
    );

    const resolveCycle = Effect.fn("LinearIssues.resolveCycle")(
      function* ({ orgId, id, url }: ResolveLinearCycleOptions) {
        const identity = parseLinearCycleIdentity(id);
        const cycleId = identity ? id : yield* readEntityId(id);
        const { token, accountExternalId } = yield* readConnection(orgId);
        const post = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
          HttpClientRequest.bearerToken(token),
        );
        const send = <A, I>(schema: Schema.Schema<A, I>, payload: unknown) =>
          client
            .execute(post.pipe(HttpClientRequest.bodyUnsafeJson(payload)))
            .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(schema)));

        if (identity) {
          const body = yield* send(LinearTeamCycleResponse, {
            query: LINEAR_TEAM_CYCLE_QUERY,
            variables: { team: identity.team, number: identity.number },
          });

          return yield* readLinearTeamCycleDetails({ response: body, accountExternalId, url });
        }

        const body = yield* send(LinearCycleResponse, {
          query: LINEAR_CYCLE_QUERY,
          variables: { id: cycleId },
        });

        return yield* readLinearCycleDetails({ response: body, accountExternalId, url });
      },
      Effect.timeout("10 seconds"),
      Effect.catchTags(linearReadErrors),
    );

    const resolve = Effect.fn("LinearIssues.resolve")(
      function* ({ orgId, target }: ResolveLinearIssueOptions) {
        if (target.kind === "project") return yield* resolveProject({ orgId, id: target.id });
        if (target.kind === "cycle")
          return yield* resolveCycle({ orgId, id: target.id, url: target.url });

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

    const readIssueMaterial = Effect.fn("LinearIssues.readIssueMaterial")(
      function* ({ orgId, identifier }: ReadLinearIssueMaterialOptions) {
        const { token, accountExternalId } = yield* readConnection(orgId);
        const send = (variables: { readonly id: string }) =>
          client
            .execute(
              HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
                HttpClientRequest.bearerToken(token),
                HttpClientRequest.bodyUnsafeJson({ query: LINEAR_MATERIAL_QUERY, variables }),
              ),
            )
            .pipe(Effect.andThen(HttpClientResponse.schemaBodyJson(LinearMaterialResponse)));

        return yield* readLinearIssueMaterial({
          send,
          accountExternalId,
          identifier: identifier.toUpperCase(),
        });
      },
      Effect.timeout(MATERIAL_BUDGET),
      Effect.catchTags(linearReadErrors),
    );

    return {
      resolve,
      resolveProject,
      resolveCycle,
      readIssueMaterial,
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
