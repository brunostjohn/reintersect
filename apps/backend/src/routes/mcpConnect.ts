import {
  HttpApi,
  HttpApiBuilder,
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpLayerRouter,
  HttpMiddleware,
  HttpServerResponse,
} from "@effect/platform";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  MCP_OAUTH_CALLBACK_PATH,
  MCP_OAUTH_CLIENT_METADATA_PATH,
  MCP_OAUTH_CONNECT_PATH,
  MCP_OAUTH_JWKS_PATH,
  MCP_OAUTH_METADATA_MAX_AGE_SECONDS,
  McpConnect,
  type McpConnectCompleted,
  peekPendingConnect,
} from "@reintersect/effect/services";
import { Effect, Layer, Match, Option, Schema } from "effect";
import { integrationsEnabled } from "#apps/registry/flag";
import { type AppConnectStart, MCP_APP_CONNECT_START_PATH } from "#mcpConnectors/appConnect";
import { OrgMiddlewareLive } from "#middleware/index";
import { CurrentOrgAndMember, OrgMiddleware } from "#middleware/org/definition";
import {
  agentConnectOutcomeOf,
  connectedSearch,
  connectFailureProperties,
  type FailedConnectContext,
  FETCH_SITE_HEADER,
  failedLanding,
  failedSearch,
  failureReasonSearch,
  landingUrl,
  type McpCompleteFailure,
  mobileLandingUrl,
  pendingConnectorId,
  pendingReturnTo,
  pendingTurn,
  sameOriginPath,
  settledByAnotherCallback,
  startedCrossSite,
} from "./mcpConnect.utils";
import {
  type AppConnectOwner,
  appOwnerFor,
  beginAppConnect,
  redirect,
  scheduleResume,
  takeAppConnectFlow,
  takeAppConnectStart,
} from "./mcpConnectApp";

const OptionalParam = Schema.OptionFromUndefinedOr(Schema.String);

const RawResponse = Schema.Undefined.annotations({ jsonSchema: { type: "undefined" } });

const McpConnectGroup = HttpApiGroup.make("mcpConnect")
  .add(
    HttpApiEndpoint.get("clientMetadata", MCP_OAUTH_CLIENT_METADATA_PATH).addSuccess(RawResponse),
  )
  .add(HttpApiEndpoint.get("jwks", MCP_OAUTH_JWKS_PATH).addSuccess(RawResponse))
  .add(
    HttpApiEndpoint.get("connect", MCP_OAUTH_CONNECT_PATH)
      .setUrlParams(
        Schema.Struct({
          connectorId: Schema.String,
          scope: OptionalParam,
          conversationId: OptionalParam,
          toolCallId: OptionalParam,
          returnTo: OptionalParam,
        }),
      )
      .setHeaders(Schema.Struct({ [FETCH_SITE_HEADER]: OptionalParam }))
      .addSuccess(RawResponse)
      .addError(HttpApiError.HttpApiDecodeError)
      .middleware(OrgMiddleware),
  )
  .add(
    HttpApiEndpoint.get("appConnect", MCP_APP_CONNECT_START_PATH)
      .setUrlParams(Schema.Struct({ token: OptionalParam }))
      .setHeaders(Schema.Struct({ [FETCH_SITE_HEADER]: OptionalParam }))
      .addSuccess(RawResponse)
      .addError(HttpApiError.HttpApiDecodeError),
  )
  .add(
    HttpApiEndpoint.get("callback", MCP_OAUTH_CALLBACK_PATH)
      .setUrlParams(
        Schema.Struct({
          state: OptionalParam,
          code: OptionalParam,
          iss: OptionalParam,
          error: OptionalParam,
        }),
      )
      .setHeaders(Schema.Struct({ cookie: OptionalParam }))
      .addSuccess(RawResponse)
      .addError(HttpApiError.HttpApiDecodeError),
  );

const McpConnectApi = HttpApi.make("McpConnectApi").add(McpConnectGroup);

const publicDocument = (document: unknown) =>
  HttpServerResponse.unsafeJson(document, {
    headers: { "cache-control": `public, max-age=${MCP_OAUTH_METADATA_MAX_AGE_SECONDS}` },
  });

const connectedLanding = (returnTo: Option.Option<string>, connectorId: string) =>
  redirect(landingUrl(returnTo, connectedSearch(connectorId)));

type Landing = (returnTo: Option.Option<string>, search: Record<string, string>) => string;

interface CallbackOwner {
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
  readonly landing: Landing;
}

const appLanding: Landing = (_returnTo, search) => mobileLandingUrl(search);

const appOwner = ({ org, user }: AppConnectOwner): CallbackOwner => ({
  org,
  user,
  landing: appLanding,
});

const afterConnected = Effect.fn("mcpConnect.afterConnected")(
  function* ({ connectorId, memberId, conversationId, toolCallId }: McpConnectCompleted) {
    const db = yield* PrismaService;
    const backgroundJobs = yield* BackgroundJobs;

    yield* Effect.transposeMapOption(Option.all({ conversationId, toolCallId }), (turn) =>
      scheduleResume({ memberId, connectorId, ...turn }, { outcome: "connected" }),
    );

    const connector = yield* db.mcpConnector.findUnique({
      where: { id: connectorId },
      select: { toolSnapshotAt: true },
    });

    yield* Effect.when(
      backgroundJobs("mcp-tool-snapshot", { payload: { connectorId, memberId } }),
      () => connector !== null && connector.toolSnapshotAt === null,
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not schedule work after an MCP connection", { cause }),
  ),
);

const peekPending = (state: Option.Option<string>) =>
  Effect.transposeMapOption(state, peekPendingConnect).pipe(
    Effect.map(Option.flatten),
    Effect.catchTag("McpOAuthStorageError", () => Effect.succeedNone),
  );

const captureConnectFailure = Effect.fn("mcpConnect.captureFailure")(function* (
  pending: Option.Option<FailedConnectContext>,
  failure: McpCompleteFailure,
) {
  const analytics = yield* AnalyticsService;

  const failed = Option.flatMap(pending, (owner) =>
    Option.map(connectFailureProperties(owner, failure), (properties) => ({ owner, properties })),
  );

  yield* Effect.transposeMapOption(failed, ({ owner, properties }) =>
    analytics
      .forSubject({ userId: owner.userId, memberId: owner.memberId, orgId: owner.organizationId })
      .capture("mcp_connection_failed", properties),
  );
});

interface CallbackParams {
  readonly state: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly iss: Option.Option<string>;
  readonly error: Option.Option<string>;
}

const completeCallback = Effect.fn("mcpConnect.complete")(function* (
  owner: CallbackOwner,
  urlParams: CallbackParams,
) {
  const connect = yield* McpConnect;

  const enabled = yield* integrationsEnabled({ org: owner.org, user: owner.user });

  if (!enabled) return redirect(owner.landing(Option.none(), {}));

  const pending = yield* peekPending(urlParams.state);

  return yield* connect
    .complete({
      userId: owner.user.id,
      state: urlParams.state,
      code: urlParams.code,
      iss: urlParams.iss,
      error: urlParams.error,
    })
    .pipe(
      Effect.tap(afterConnected),
      Effect.map((completed) =>
        redirect(owner.landing(completed.returnTo, connectedSearch(completed.connectorId))),
      ),
      Effect.catchAll((failure) =>
        Effect.logWarning("Failed to complete an MCP connection", { failure }).pipe(
          Effect.zipRight(captureConnectFailure(pending, failure)),
          Effect.zipRight(
            Effect.transposeMapOption(
              Option.filter(
                pendingTurn(pending, owner.user.id),
                () => !settledByAnotherCallback(failure),
              ),
              (turn) => scheduleResume(turn, agentConnectOutcomeOf(failure)),
            ),
          ),
          Effect.as(
            redirect(
              owner.landing(
                pendingReturnTo(pending, owner.user.id),
                failedSearch({ connectorId: pendingConnectorId(pending, owner.user.id), failure }),
              ),
            ),
          ),
        ),
      ),
    );
});

const sessionOwner = Effect.gen(function* () {
  const resolveSession = yield* OrgMiddleware;

  const { org, user } = yield* resolveSession;

  return { org, user, landing: landingUrl } satisfies CallbackOwner;
});

const McpConnectApiLive = HttpApiBuilder.group(McpConnectApi, "mcpConnect", (handlers) =>
  handlers
    .handle("clientMetadata", () =>
      Effect.map(McpConnect, (connect) => publicDocument(connect.clientMetadataDocument)),
    )
    .handle("jwks", () => Effect.map(McpConnect, (connect) => publicDocument(connect.jwks)))
    .handle(
      "connect",
      Effect.fn("mcpConnect.begin")(function* ({ urlParams, headers }) {
        const { member, org, user } = yield* CurrentOrgAndMember;
        const connect = yield* McpConnect;

        const returnTo = sameOriginPath(urlParams.returnTo);
        const turn = Option.all({
          conversationId: urlParams.conversationId,
          toolCallId: urlParams.toolCallId,
        }).pipe(
          Option.map((ids) => ({
            memberId: member.id,
            connectorId: urlParams.connectorId,
            ...ids,
          })),
        );

        if (startedCrossSite(headers[FETCH_SITE_HEADER])) {
          yield* Effect.logWarning("Refused an MCP connection started from another site", {
            connectorId: urlParams.connectorId,
          });

          return redirect(landingUrl(returnTo, {}));
        }

        const enabled = yield* integrationsEnabled({ org, user });

        if (!enabled) return redirect(landingUrl(returnTo, {}));

        return yield* connect
          .begin({
            connectorId: urlParams.connectorId,
            memberId: member.id,
            userId: user.id,
            organizationId: org.id,
            scope: Option.getOrUndefined(urlParams.scope),
            conversationId: Option.getOrUndefined(urlParams.conversationId),
            toolCallId: Option.getOrUndefined(urlParams.toolCallId),
            returnTo: Option.getOrUndefined(returnTo),
          })
          .pipe(
            Effect.flatMap((begun) =>
              Match.valueTags(begun, {
                Authorize: ({ authorizationUrl }) => Effect.succeed(redirect(authorizationUrl)),
                Ready: () =>
                  Effect.transposeMapOption(turn, (waiting) =>
                    scheduleResume(waiting, { outcome: "connected" }),
                  ).pipe(Effect.as(connectedLanding(returnTo, urlParams.connectorId))),
              }),
            ),
            Effect.catchAll((failure) =>
              Effect.logWarning("Failed to begin an MCP connection", { failure }).pipe(
                Effect.zipRight(
                  Effect.transposeMapOption(turn, (waiting) =>
                    scheduleResume(waiting, agentConnectOutcomeOf(failure)),
                  ),
                ),
                Effect.as(
                  redirect(
                    failedLanding({
                      returnTo,
                      connectorId: Option.some(urlParams.connectorId),
                      failure,
                    }),
                  ),
                ),
              ),
            ),
          );
      }),
    )
    .handle(
      "appConnect",
      Effect.fn("mcpConnect.appStart")(function* ({ urlParams, headers }) {
        if (startedCrossSite(headers[FETCH_SITE_HEADER])) {
          yield* Effect.logWarning("Refused an app MCP connection opened from another site");

          return redirect(mobileLandingUrl(failureReasonSearch("session-mismatch")));
        }

        const start = yield* takeAppConnectStart(urlParams.token).pipe(
          Effect.catchTag("RedisError", (cause) =>
            Effect.logWarning("Could not read an app MCP connection start", { cause }).pipe(
              Effect.as(Option.none<AppConnectStart>()),
            ),
          ),
        );
        const owner = yield* appOwnerFor(start);

        return yield* Option.match(owner, {
          onNone: () =>
            Effect.succeed(redirect(mobileLandingUrl(failureReasonSearch("state-invalid")))),
          onSome: beginAppConnect,
        });
      }, HttpMiddleware.withLoggerDisabled),
    )
    .handle(
      "callback",
      Effect.fn("mcpConnect.callback")(function* ({ urlParams, headers }) {
        const appFlow = yield* takeAppConnectFlow({
          state: urlParams.state,
          cookie: headers.cookie,
        }).pipe(
          Effect.catchTag("RedisError", (cause) =>
            Effect.logWarning("Could not read an app MCP connection", { cause }).pipe(
              Effect.as(Option.none<AppConnectStart>()),
            ),
          ),
        );

        if (Option.isSome(appFlow)) {
          const owner = yield* appOwnerFor(appFlow);

          return yield* Option.match(owner, {
            onNone: () =>
              Effect.succeed(redirect(mobileLandingUrl(failureReasonSearch("session-mismatch")))),
            onSome: (found) => completeCallback(appOwner(found), urlParams),
          });
        }

        return yield* sessionOwner.pipe(
          Effect.matchEffect({
            onFailure: (cause) =>
              Effect.logWarning("Could not resolve who is completing an MCP connection", {
                cause,
              }).pipe(
                Effect.as(
                  redirect(landingUrl(Option.none(), failureReasonSearch("session-mismatch"))),
                ),
              ),
            onSuccess: (owner) => completeCallback(owner, urlParams),
          }),
        );
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));

export const McpConnectRoutes = HttpLayerRouter.addHttpApi(McpConnectApi).pipe(
  Layer.provide(McpConnectApiLive),
  Layer.fresh,
);
