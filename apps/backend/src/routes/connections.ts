import { HttpServerRequest } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  IntegrationProviderSchema,
  integrationProviderLabel,
  integrationToolkitSlug,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  Composio,
  composioWorkspaceUserId,
  Integrations,
  linkToolkitAccount,
  RedisClientService,
} from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Schema } from "effect";
import { ConnectionError, ConnectionNotConnectableCause, UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { ConnectionsRPC } from "#rpc";
import { type Connection, ConnectionStatusSchema } from "#schema/index";
import { agentConversationWritableBy } from "#services/realtimeActivityAccess";
import {
  describeComposioFailure,
  listReachableConnections,
  listToolkitPage,
  readToolkitDetails,
  upstreamFailure,
} from "./connections.utils";
import { mapIntegrationFailure, providerFromSlug, requireAdminOrOwner } from "./integrations.utils";
import { rememberMobileIntegration } from "./mobileIntegrationState";

const UPSTREAM_REASON_MAX_LENGTH = 200;

const OWNED_PROVIDER_LABELS = Array.map(
  IntegrationProviderSchema.literals,
  integrationProviderLabel,
).join(" and ");

const clampUpstreamReason = (reason: string) => reason.slice(0, UPSTREAM_REASON_MAX_LENGTH);

const connectionWatchPrefix = (memberId: string) => `connection-watch_${memberId}_`;

const readConnectionStatus = Effect.fn("connections.readConnectionStatus")(function* (
  status: string,
) {
  if (Schema.is(ConnectionStatusSchema)(status)) return status;

  yield* Effect.logWarning("Composio reported a connection status outside the contract", {
    status: clampUpstreamReason(status),
  });

  return "FAILED" as const;
});

export const ConnectionsRPCLive = ConnectionsRPC.toLayer(
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService;
    const composio = yield* Composio;
    const integrations = yield* Integrations;
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const scheduleJob = yield* BackgroundJobs;

    return {
      ListConnections: Effect.fn("connections.listConnections")(function* () {
        const { org, member } = yield* CurrentPaid;

        const accounts = yield* listReachableConnections({ memberId: member.id, orgId: org.id });

        return yield* Effect.forEach(
          accounts,
          Effect.fn(function* (account) {
            const metadata = yield* readToolkitDetails(account.toolkit.slug);
            const status = yield* readConnectionStatus(account.status);

            return {
              id: account.id,
              toolkitSlug: account.toolkit.slug,
              toolkitName: metadata.name,
              status,
              statusReason:
                account.statusReason === null ? null : clampUpstreamReason(account.statusReason),
              isDisabled: account.isDisabled,
              createdAt: account.createdAt,
              scope: account.scope,
            } satisfies Connection;
          }),
          { concurrency: 8 },
        );
      }),

      ListAvailableToolkits: Effect.fn("connections.listAvailableToolkits")(function* ({
        search,
        cursor,
        limit,
      }) {
        return yield* listToolkitPage({ search, cursor, limit });
      }),

      GetToolkit: Effect.fn("connections.getToolkit")(function* ({ slug }) {
        const { name } = yield* readToolkitDetails(slug);

        return { slug, name };
      }),

      BeginConnection: Effect.fn("connections.beginConnection")(function* ({ toolkitSlug, scope }) {
        const { org, member, user } = yield* CurrentPaid;

        const analyticsSession = analytics.sessionFromAuth({ user, member, org });

        const owned = providerFromSlug(toolkitSlug);

        if (scope === "workspace") {
          yield* requireAdminOrOwner(member);

          if (Option.isSome(owned)) {
            return yield* new ConnectionError({
              message: `${OWNED_PROVIDER_LABELS} connect for the whole workspace through Integrations`,
              cause: new ConnectionNotConnectableCause({
                toolkitSlug,
                reason: "Use Settings → Workspace → Integrations for this app",
              }),
            });
          }
        }

        yield* analyticsSession.capture("connection_started", {
          toolkit_slug: toolkitSlug,
          scope: scope ?? "member",
        });

        if (Option.isSome(owned)) {
          const { authorizeUrl } = yield* integrations
            .begin({ memberId: member.id, provider: owned.value, returnTo: null })
            .pipe(mapIntegrationFailure({ provider: owned.value, operation: "begin" }));

          yield* rememberMobileIntegration({
            authorizeUrl,
            provider: owned.value,
            scope: "member",
            memberId: member.id,
            orgId: org.id,
            userId: user.id,
          }).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.fail(
                upstreamFailure(
                  "integration.mobile.begin",
                  "Failed to begin mobile integration authorization",
                ),
              ),
            ),
          );

          return {
            connectedAccountId: null,
            redirectUrl: authorizeUrl,
            status: "INITIATED" as const,
            ownedProvider: owned.value,
          };
        }

        const composioUserId = scope === "workspace" ? composioWorkspaceUserId(org.id) : member.id;

        const inbound = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest);
        const mobileCallbackUrl = Match.value(scope).pipe(
          Match.when(
            "workspace",
            () => "com.reintersect.mobile:///settings/agents/workspace/connectors",
          ),
          Match.orElse(() => "com.reintersect.mobile:///settings/agents/connectors"),
        );
        const callbackUrl =
          Option.isSome(inbound) && inbound.value.headers["x-reintersect-product"] === "mobile"
            ? mobileCallbackUrl
            : undefined;

        const request = yield* linkToolkitAccount({
          userId: composioUserId,
          toolkit: toolkitSlug,
          callbackUrl,
        }).pipe(
          Effect.provideService(Composio, composio),
          Effect.tapError((error) =>
            Effect.logError("Composio refused to start a connection", { toolkitSlug, error }),
          ),
          Effect.catchTag("ComposioError", (error) => {
            const { reason, isRequestFault } = describeComposioFailure(error);

            return Effect.fail(
              isRequestFault
                ? new ConnectionError({
                    message: "This app cannot be connected right now",
                    cause: new ConnectionNotConnectableCause({
                      toolkitSlug,
                      reason: clampUpstreamReason(reason),
                    }),
                  })
                : upstreamFailure("connectedAccounts.link", "Failed to start this connection"),
            );
          }),
        );

        const status = yield* readConnectionStatus(request.status ?? "INITIATED");

        return {
          connectedAccountId: request.id,
          redirectUrl: request.redirectUrl ?? null,
          status,
          ownedProvider: null,
        };
      }),

      PollConnection: Effect.fn("connections.pollConnection")(function* ({ connectedAccountId }) {
        const { org, member } = yield* CurrentPaid;

        const accounts = yield* listReachableConnections({ memberId: member.id, orgId: org.id });
        const owned = accounts.find((account) => account.id === connectedAccountId);

        if (!owned) {
          return yield* new UnauthorizedError({ message: "Connection not found" });
        }

        const status = yield* readConnectionStatus(owned.status);

        return { status };
      }),

      WatchConnection: Effect.fn("connections.watchConnection")(function* ({
        chatId,
        messageId,
        toolCallId,
        connectedAccountId,
        toolkitSlug,
      }) {
        const { org, member, user } = yield* CurrentPaid;

        yield* db.memberAgentConversation
          .findFirstOrThrow({
            where: {
              id: chatId,
              AND: [
                agentConversationWritableBy({
                  memberId: member.id,
                  orgId: org.id,
                  userId: user.id,
                }),
              ],
            },
          })
          .pipe(
            Effect.catchTags({
              PrismaRecordNotFoundError: () =>
                Effect.fail(new UnauthorizedError({ message: "Chat not found" })),
              PrismaConnectionError: (error) => Effect.die(error),
            }),
          );

        yield* db.memberAgentConversationAssistantMessage
          .findFirstOrThrow({ where: { id: messageId, event: { conversationId: chatId } } })
          .pipe(
            Effect.catchTags({
              PrismaRecordNotFoundError: () =>
                Effect.fail(new UnauthorizedError({ message: "Message not found" })),
              PrismaConnectionError: (error) => Effect.die(error),
            }),
          );

        const accounts = yield* listReachableConnections({ memberId: member.id, orgId: org.id });

        if (!accounts.some((account) => account.id === connectedAccountId)) {
          return yield* new UnauthorizedError({ message: "Connection not found" });
        }

        const watchId = `${connectionWatchPrefix(member.id)}${createId()}`;

        yield* scheduleJob("watch-connection", {
          payload: {
            memberId: member.id,
            chatId,
            messageId,
            toolCallId,
            connectedAccountId,
            toolkitSlug,
            watchId,
          },
          idempotencyKey: watchId,
        }).pipe(
          Effect.mapError(() =>
            upstreamFailure("jobs.watchConnection", "Failed to watch this connection"),
          ),
        );

        return { watchId };
      }),

      StopConnectionWatch: Effect.fn("connections.stopConnectionWatch")(function* ({ watchId }) {
        const { member } = yield* CurrentPaid;

        if (!watchId.startsWith(connectionWatchPrefix(member.id))) {
          return yield* new UnauthorizedError({ message: "Watch not found" });
        }

        yield* redis
          .synchronizedFiberInterrupt(watchId)
          .interrupt.pipe(
            Effect.mapError(() =>
              upstreamFailure("redis.interrupt", "Failed to stop watching this connection"),
            ),
          );

        return { stopped: true as const };
      }),

      RemoveConnection: Effect.fn("connections.removeConnection")(function* ({
        connectedAccountId,
      }) {
        const { org, member, user } = yield* CurrentPaid;

        const analyticsSession = analytics.sessionFromAuth({ user, member, org });

        const ownedConnections = yield* integrations
          .listForMember(member.id)
          .pipe(mapIntegrationFailure({ provider: "Github", operation: "listForMember" }));

        const ownedMatch = Array.findFirst(
          ownedConnections,
          (connection) =>
            connection.id === connectedAccountId ||
            connection.composioConnectedAccountId === connectedAccountId,
        );

        if (Option.isSome(ownedMatch)) {
          const { provider } = ownedMatch.value;

          yield* integrations
            .disconnect({ memberId: member.id, provider })
            .pipe(mapIntegrationFailure({ provider, operation: "disconnect" }));

          yield* analyticsSession.capture("connection_removed", {
            toolkit_slug: integrationToolkitSlug(provider),
            scope: "member",
          });

          return { removed: true as const };
        }

        const accounts = yield* listReachableConnections({ memberId: member.id, orgId: org.id });
        const target = accounts.find((account) => account.id === connectedAccountId);

        if (target === undefined) {
          return yield* new UnauthorizedError({ message: "Connection not found" });
        }

        yield* requireAdminOrOwner(member).pipe(Effect.when(() => target.scope === "workspace"));

        yield* composio.connectedAccounts
          .delete(connectedAccountId)
          .pipe(
            Effect.catchTag("ComposioError", () =>
              Effect.fail(
                upstreamFailure("connectedAccounts.delete", "Failed to remove the connection"),
              ),
            ),
          );

        yield* analyticsSession.capture("connection_removed", {
          toolkit_slug: target.toolkit.slug,
          scope: target.scope,
        });

        return { removed: true as const };
      }),
    };
  }),
);
