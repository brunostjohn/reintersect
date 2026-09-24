import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { CodingRepositorySummary } from "@reintersect/effect/types";
import { CONNECTOR_RESOURCE_SYNC_FLOOR_MS } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  connectorLinkOfTarget,
  connectorResourceStateOf,
  integrationToolkitSlug,
  workspaceIntegrationCooldown,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  ConnectorResources,
  GithubReferences,
  LinearIssues,
  readCodingRepositories,
  readLinearTeams,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { listInstallationRepositories } from "@reintersect/effect/services/githubRepositories";
import { Array, Clock, Effect, Option } from "effect";
import { scheduleConnectorMemoryConsolidation } from "#agentMemorySync";
import { observeExternalReferenceRequest } from "#analytics/externalReferences";
import { scheduleConnectorResourceSync } from "#connectorMemorySync";
import { IntegrationError, IntegrationNotConfiguredCause } from "#errors/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import { mapIntegrationFailure, requireAdminOrOwner } from "./integrations.utils";
import { granolaIntegrationHandlers } from "./integrationsGranola";
import { activeLinearIntegration, linearEmojiIntegrationHandlers } from "./integrationsLinearEmoji";

const LIST_GITHUB_REPOSITORIES_OPERATION = "listWorkspaceGithubRepositories";

const linkedGithubRepositories = Effect.fn("integrations.linkedGithubRepositories")(function* (
  orgId: string,
) {
  return yield* readCodingRepositories(orgId).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not read the linked GitHub repositories a search scopes to", {
        cause,
        organizationId: orgId,
      }).pipe(Effect.as(Option.none<ReadonlyArray<CodingRepositorySummary>>())),
    ),
    Effect.map(Option.getOrElse((): ReadonlyArray<CodingRepositorySummary> => [])),
  );
});
const LIST_LINEAR_TEAMS_OPERATION = "listWorkspaceLinearTeams";

interface ResolveAndPersistOptions {
  readonly orgId: string;
  readonly target: ExternalReferenceTarget;
}

const resolveAndPersist = Effect.fn("integrations.resolveAndPersist")(function* ({
  orgId,
  target,
}: ResolveAndPersistOptions) {
  const resources = yield* ConnectorResources;

  const resolved = yield* resources.resolveExternalReference({ orgId, target });
  const now = new Date(yield* Clock.currentTimeMillis);
  const written = yield* resources
    .writeConnectorResourceSnapshot({
      details: resolved.details,
      now,
      organizationId: orgId,
      target: resolved.target,
    })
    .pipe(
      Effect.tapError((cause) =>
        Effect.logWarning("Could not persist a resolved external reference", {
          cause,
          organizationId: orgId,
          provider: target.provider,
        }),
      ),
      Effect.option,
    );

  const settled = Option.exists(
    written,
    ({ next, previous }) =>
      previous !== null &&
      !connectorResourceStateOf(previous).terminal &&
      connectorResourceStateOf(next).terminal,
  );

  yield* scheduleConnectorMemoryConsolidation(orgId).pipe(Effect.when(() => settled));

  return { details: resolved.details, syncedAt: Option.isSome(written) ? now : null };
});

const refreshExternalReference = Effect.fn("integrations.refreshExternalReference")(function* ({
  orgId,
  target,
}: ResolveAndPersistOptions) {
  const db = yield* PrismaService;

  const link = connectorLinkOfTarget({ ...target, url: target.url ?? "" });
  const stored = yield* db.connectorResource
    .findUnique({
      where: {
        organizationId_externalRef: { organizationId: orgId, externalRef: link.externalRef },
      },
      select: { syncedAt: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the connector record a refresh names", {
          cause,
          externalRef: link.externalRef,
          organizationId: orgId,
        }).pipe(Effect.as(Option.none<{ readonly syncedAt: Date | null }>())),
      ),
    );

  const now = new Date(yield* Clock.currentTimeMillis);
  const syncedAt = Option.match(stored, { onNone: () => null, onSome: (row) => row.syncedAt });

  if (syncedAt !== null && now.getTime() - syncedAt.getTime() < CONNECTOR_RESOURCE_SYNC_FLOOR_MS) {
    return { status: "fresh" as const, syncedAt, retryAt: null };
  }

  const integration = yield* db.workspaceIntegration
    .findUnique({
      where: { organizationId_provider: { organizationId: orgId, provider: link.provider } },
      select: { metadata: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the provider cooldown a refresh needs", {
          cause,
          organizationId: orgId,
          provider: link.provider,
        }).pipe(Effect.as(Option.none<{ readonly metadata: unknown }>())),
      ),
    );
  const cooldown = Option.flatMap(integration, ({ metadata }) =>
    workspaceIntegrationCooldown({ metadata, now, provider: link.provider }),
  );

  if (Option.isSome(cooldown)) {
    return { status: "cooling" as const, syncedAt, retryAt: cooldown.value };
  }

  if (Option.isNone(stored)) {
    const resolved = yield* resolveAndPersist({ orgId, target });

    return { status: "resolved" as const, syncedAt: resolved.syncedAt, retryAt: null };
  }

  yield* scheduleConnectorResourceSync({
    externalRef: link.externalRef,
    organizationId: orgId,
    reason: "viewer",
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logError("Could not schedule a connector resource refresh", {
        cause,
        externalRef: link.externalRef,
        organizationId: orgId,
      }),
    ),
  );

  return { status: "scheduled" as const, syncedAt, retryAt: null };
});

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
        const auth = yield* CurrentOrgAndMember;
        const linearIssues = yield* LinearIssues;

        return yield* observeExternalReferenceRequest(
          linearIssues.search({
            orgId: auth.org.id,
            query,
            filter,
            cursor,
            memberId: auth.member.id,
          }),
          {
            auth,
            provider: "linear",
            operation: "search",
            searchFilter: filter,
            resultCount: (result) => result.issues.length,
          },
        );
      }),
      SearchGithub: Effect.fn("integrations.searchGithub")(function* ({ query, filter }) {
        const auth = yield* CurrentOrgAndMember;
        const githubReferences = yield* GithubReferences;

        const repositories = yield* linkedGithubRepositories(auth.org.id);

        return yield* observeExternalReferenceRequest(
          githubReferences.search({
            orgId: auth.org.id,
            memberId: auth.member.id,
            query,
            filter,
            repositories,
          }),
          {
            auth,
            provider: "github",
            operation: "search",
            searchFilter: filter,
            resultCount: (result) =>
              result.repositories.length +
              result.issues.length +
              result.pullRequests.length +
              result.code.items.length,
          },
        );
      }),
      ResolveExternalReference: Effect.fn("integrations.resolveExternalReference")(function* ({
        target,
      }) {
        const auth = yield* CurrentOrgAndMember;

        return yield* observeExternalReferenceRequest(
          resolveAndPersist({ orgId: auth.org.id, target }).pipe(
            Effect.map(({ details }) => details),
          ),
          {
            auth,
            provider: target.provider,
            operation: "resolve",
            resultCount: () => 1,
          },
        );
      }),
      RefreshExternalReference: Effect.fn("integrations.refreshExternalReference")(function* ({
        target,
      }) {
        const auth = yield* CurrentOrgAndMember;

        return yield* observeExternalReferenceRequest(
          refreshExternalReference({ orgId: auth.org.id, target }),
          {
            auth,
            provider: target.provider,
            operation: "refresh",
            resultCount: () => 1,
          },
        );
      }),

      ...granolaIntegrationHandlers,
      ...linearEmojiIntegrationHandlers,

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

      ListWorkspaceLinearTeams: Effect.fn("integrations.listWorkspaceLinearTeams")(function* () {
        const { org, member } = yield* CurrentPaid;

        yield* requireAdminOrOwner(member);

        const { accessToken } = yield* activeLinearIntegration(
          org.id,
          LIST_LINEAR_TEAMS_OPERATION,
          "Connect Linear to the workspace before linking a team",
        );

        const teams = yield* readLinearTeams(accessToken).pipe(
          mapIntegrationFailure({ provider: "Linear", operation: LIST_LINEAR_TEAMS_OPERATION }),
        );

        return { teams };
      }),
    };
  }),
);
