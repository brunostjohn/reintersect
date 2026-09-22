import { integrationToolkitSlug } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  GithubReferences,
  LinearIssues,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { listInstallationRepositories } from "@reintersect/effect/services/githubRepositories";
import { Array, Effect, Match, Option } from "effect";
import { observeExternalReferenceRequest } from "#analytics/externalReferences";
import { IntegrationError, IntegrationNotConfiguredCause } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import { mapIntegrationFailure, requireAdminOrOwner } from "./integrations.utils";

const LIST_GITHUB_REPOSITORIES_OPERATION = "listWorkspaceGithubRepositories";

export const IntegrationsRPCLive = IntegrationsRPC.toLayer(
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;
    const workspaceIntegrations = yield* WorkspaceIntegrations;

    return {
      SearchLinearIssues: Effect.fn("integrations.searchLinearIssues")(function* ({
        query,
        filter,
        cursor,
      }) {
        const { org, member } = yield* CurrentPaid;
        const linearIssues = yield* LinearIssues;

        return yield* observeExternalReferenceRequest(
          linearIssues.search({ orgId: org.id, query, filter, cursor, memberId: member.id }),
          {
            provider: "linear",
            operation: "search",
            searchFilter: filter,
            resultCount: (result) => result.issues.length,
          },
        );
      }),
      ResolveExternalReference: Effect.fn("integrations.resolveExternalReference")(function* ({
        target,
      }) {
        const { org } = yield* CurrentPaid;

        const request = Match.value(target).pipe(
          Match.discriminatorsExhaustive("provider")({
            github: (githubTarget) =>
              Effect.flatMap(GithubReferences, (github) =>
                github.resolve({ orgId: org.id, target: githubTarget }),
              ),
            linear: (linearTarget) =>
              Effect.flatMap(LinearIssues, (linear) =>
                linear.resolve({ orgId: org.id, target: linearTarget }),
              ),
          }),
        );

        return yield* observeExternalReferenceRequest(request, {
          provider: target.provider,
          operation: "resolve",
          resultCount: () => 1,
        });
      }),
      BeginWorkspaceIntegration: Effect.fn("integrations.beginWorkspaceIntegration")(function* ({
        provider,
        returnTo,
      }) {
        const { org, member, user } = yield* CurrentPaid;

        yield* requireAdminOrOwner(member);

        yield* analytics.sessionFromAuth({ user, member, org }).capture("connection_started", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "workspace",
        });

        return yield* workspaceIntegrations
          .begin({ orgId: org.id, memberId: member.id, provider, returnTo: returnTo ?? null })
          .pipe(mapIntegrationFailure({ provider, operation: "beginWorkspace" }));
      }),

      ListWorkspaceGithubRepositories: Effect.fn("integrations.listWorkspaceGithubRepositories")(
        function* () {
          const { org, member } = yield* CurrentPaid;

          yield* requireAdminOrOwner(member);

          yield* workspaceIntegrations.ensureFreshForOrg({ orgId: org.id, providers: ["Github"] });

          const integration = yield* readWorkspaceIntegration({
            orgId: org.id,
            provider: "Github",
          }).pipe(
            mapIntegrationFailure({
              provider: "Github",
              operation: LIST_GITHUB_REPOSITORIES_OPERATION,
            }),
          );

          const { accessToken } = yield* Option.match(
            Option.flatMap(integration, (row) =>
              row.status === "Active"
                ? Option.fromNullable(row.githubProviderSpecifics)
                : Option.none(),
            ),
            {
              onNone: () =>
                Effect.fail(
                  new IntegrationError({
                    message: "Connect the workspace GitHub App before choosing a repository",
                    cause: new IntegrationNotConfiguredCause({ provider: "Github" }),
                  }),
                ),
              onSome: Effect.succeed,
            },
          );

          const repositories = yield* listInstallationRepositories({
            installationToken: accessToken,
          }).pipe(
            mapIntegrationFailure({
              provider: "Github",
              operation: LIST_GITHUB_REPOSITORIES_OPERATION,
            }),
          );

          return {
            repositories: Array.map(repositories, (repository) => ({
              id: repository.id,
              fullName: repository.fullName,
              defaultBranch: repository.defaultBranch,
              private: repository.private,
            })),
          };
        },
      ),
    };
  }),
);
