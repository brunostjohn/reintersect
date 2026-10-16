import type { CodingRepositorySummary } from "@reintersect/effect/types";
import type { ReferenceRequestOptions } from "./integrationsReferences";
import { CONNECTOR_RESOURCE_SYNC_FLOOR_MS } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  connectorLinkOfTarget,
  integrationToolkitSlug,
  isIntegrationProvider,
  workspaceIntegrationCooldown,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  GithubReferences,
  LinearIssues,
  readCodingRepositories,
  readLinearTeams,
  readWorkspaceIntegration,
  WorkspaceIntegrations,
  webReferenceStartsCrawl,
} from "@reintersect/effect/services";
import { listInstallationRepositories } from "@reintersect/effect/services/githubRepositories";
import { Array, Clock, Effect, Match, Option } from "effect";
import { observeExternalReferenceRequest } from "#analytics/externalReferences";
import { scheduleConnectorResourceSync } from "#connectorMemorySync";
import {
  IntegrationError,
  IntegrationNotConfiguredCause,
  IntegrationUpstreamCause,
} from "#errors/index";
import { CurrentOrgAndMember, type OrgAndMember } from "#middleware/org/definition";
import { CurrentPaid } from "#middleware/paid/definition";
import { IntegrationsRPC } from "#rpc";
import { mapIntegrationFailure, requireAdminOrOwner } from "./integrations.utils";
import { granolaIntegrationHandlers } from "./integrationsGranola";
import { activeLinearIntegration, linearEmojiIntegrationHandlers } from "./integrationsLinearEmoji";
import {
  cachedMemberReference,
  consumeWebResolveBudget,
  readStoredReference,
  refreshWebReference,
  resolveAndPersist,
} from "./integrationsReferences";
import { resolveCallShareLink, resolvePublicLinkShare } from "./integrationsShareLinks";
import { rememberMobileIntegration } from "./mobileIntegrationState";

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

const refreshConnectorReference = Effect.fn("integrations.refreshConnectorReference")(function* ({
  session,
  target,
}: ReferenceRequestOptions) {
  const db = yield* PrismaService;

  const { orgId } = session;
  const link = connectorLinkOfTarget({ ...target, url: target.url ?? "" });
  const stored = yield* readStoredReference({ session, target });
  const now = new Date(yield* Clock.currentTimeMillis);
  const syncedAt = Option.match(stored, { onNone: () => null, onSome: (row) => row.syncedAt });

  if (syncedAt !== null && now.getTime() - syncedAt.getTime() < CONNECTOR_RESOURCE_SYNC_FLOOR_MS) {
    return { status: "fresh" as const, syncedAt, retryAt: null };
  }

  const cooldown = yield* Option.match(Option.liftPredicate(link.provider, isIntegrationProvider), {
    onNone: () => Effect.succeedNone,
    onSome: (provider) =>
      db.workspaceIntegration
        .findUnique({
          where: { organizationId_provider: { organizationId: orgId, provider } },
          select: { metadata: true },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not read the provider cooldown a refresh needs", {
              cause,
              organizationId: orgId,
              provider,
            }).pipe(Effect.as(Option.none<{ readonly metadata: unknown }>())),
          ),
          Effect.map((row) =>
            Option.flatMap(row, ({ metadata }) =>
              workspaceIntegrationCooldown({ metadata, now, provider }),
            ),
          ),
        ),
  });

  if (Option.isSome(cooldown)) {
    return { status: "cooling" as const, syncedAt, retryAt: cooldown.value };
  }

  if (Option.isNone(stored)) {
    const resolved = yield* resolveAndPersist({ session, target, trigger: "viewer" });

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

const refreshIntegrationReference = Effect.fn("integrations.refreshIntegrationReference")(
  function* ({ session, target }: ReferenceRequestOptions) {
    const now = new Date(yield* Clock.currentTimeMillis);
    const cached = yield* cachedMemberReference({ session, target, now });

    if (Option.isSome(cached)) return yield* refreshConnectorReference({ session, target });

    const resolved = yield* resolveAndPersist({ session, target, trigger: "viewer" });

    return { status: "resolved" as const, syncedAt: resolved.syncedAt, retryAt: null };
  },
);

const refreshExternalReference = Effect.fn("integrations.refreshExternalReference")(function* ({
  session,
  target,
}: ReferenceRequestOptions) {
  return yield* Match.value(target).pipe(
    Match.when({ provider: "integration" }, () => refreshIntegrationReference({ session, target })),
    Match.when({ provider: "reintersect" }, () =>
      Effect.map(Clock.currentTimeMillis, (now) => ({
        status: "fresh" as const,
        syncedAt: new Date(now),
        retryAt: null,
      })),
    ),
    Match.when({ provider: "web" }, (webTarget) =>
      refreshWebReference({ session, target: webTarget }),
    ),
    Match.orElse(() => refreshConnectorReference({ session, target })),
  );
});

const activitySessionOf = ({ member, org, user }: OrgAndMember) => ({
  memberId: member.id,
  orgId: org.id,
  userId: user.id,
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
          webReferenceStartsCrawl(target.identifier).pipe(
            Effect.flatMap((startsCrawl) =>
              consumeWebResolveBudget(auth.member.id).pipe(Effect.when(() => startsCrawl)),
            ),
            Effect.when(() => target.provider === "web"),
            Effect.zipRight(
              resolveAndPersist({ session: activitySessionOf(auth), target, trigger: "viewer" }),
            ),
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
      ResolveCallShareLink: Effect.fn("integrations.resolveCallShareLinkRequest")(function* ({
        url,
      }) {
        const auth = yield* CurrentOrgAndMember;

        return yield* observeExternalReferenceRequest(
          resolveCallShareLink({ session: activitySessionOf(auth), url }),
          {
            auth,
            provider: "reintersect",
            operation: "resolve",
            resultCount: () => 1,
          },
        );
      }),
      ResolvePublicLinkShare: Effect.fn("integrations.resolvePublicLinkShareRequest")(function* ({
        url,
      }) {
        const auth = yield* CurrentOrgAndMember;

        return yield* observeExternalReferenceRequest(
          resolvePublicLinkShare({ session: activitySessionOf(auth), url }),
          {
            auth,
            provider: "reintersect",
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
          refreshExternalReference({ session: activitySessionOf(auth), target }),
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

        const started = yield* workspaceIntegrations
          .begin({ orgId: org.id, memberId: member.id, provider, returnTo: returnTo ?? null })
          .pipe(mapIntegrationFailure({ provider, operation: "beginWorkspace" }));

        yield* rememberMobileIntegration({
          authorizeUrl: started.authorizeUrl,
          provider,
          scope: "workspace",
          memberId: member.id,
          orgId: org.id,
          userId: user.id,
        }).pipe(
          Effect.catchTag("RedisError", () =>
            Effect.fail(
              new IntegrationError({
                message: "Failed to begin mobile integration authorization",
                cause: new IntegrationUpstreamCause({ provider, operation: "beginWorkspace" }),
              }),
            ),
          ),
        );

        return started;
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
