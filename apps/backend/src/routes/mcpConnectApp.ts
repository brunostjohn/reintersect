import type { AppConnectStart } from "#mcpConnectors/appConnect";
import type { AgentConnectOutcome, AgentConnectTurn } from "./mcpConnect.utils";
import { Cookies, HttpServerResponse } from "@effect/platform";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { McpConnect } from "@reintersect/effect/services";
import { McpOAuthStorageError } from "@reintersect/effect/services/mcpOAuthErrors";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { integrationsEnabled } from "#apps/registry/flag";
import { putOneTime, takeOneTime } from "#connect/oneTimeStore";
import {
  MCP_APP_CONNECT_COOKIE,
  MCP_APP_CONNECT_FLOW_TTL,
  mcpAppConnectFlows,
  mcpAppConnectStarts,
} from "#mcpConnectors/appConnect";
import {
  agentConnectOutcomeOf,
  connectedSearch,
  failedSearch,
  mobileLandingUrl,
  resumeJobKey,
} from "./mcpConnect.utils";

const MCP_APP_CONNECT_COOKIE_PATH = "/integrations/mcp";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: backendUrl.startsWith("https://"),
  path: MCP_APP_CONNECT_COOKIE_PATH,
  maxAge: MCP_APP_CONNECT_FLOW_TTL,
} as const;

export interface AppConnectOwner {
  readonly start: AppConnectStart;
  readonly org: { readonly id: string };
  readonly user: { readonly id: string; readonly email: string };
}

export const takeAppConnectStart = (token: Option.Option<string>) =>
  Effect.transposeMapOption(token, (id) => takeOneTime({ store: mcpAppConnectStarts, id })).pipe(
    Effect.map(Option.flatten),
  );

export const appConnectOwnerOf = Effect.fn("mcpConnect.app.owner")(function* (
  start: AppConnectStart,
) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: {
      id: start.memberId,
      userId: start.userId,
      organizationId: start.organizationId,
      deactivated: false,
    },
    select: { user: { select: { id: true, email: true } } },
  });

  return Option.map(
    Option.fromNullable(member),
    ({ user }): AppConnectOwner => ({ start, org: { id: start.organizationId }, user }),
  );
});

interface BindAppConnectFlowOptions {
  readonly start: AppConnectStart;
  readonly state: string;
  readonly response: HttpServerResponse.HttpServerResponse;
}

export const bindAppConnectFlow = Effect.fn("mcpConnect.app.bind")(function* ({
  start,
  state,
  response,
}: BindAppConnectFlowOptions) {
  const binding = yield* putOneTime({ store: mcpAppConnectFlows, value: { ...start, state } });

  return yield* HttpServerResponse.setCookie(
    response,
    MCP_APP_CONNECT_COOKIE,
    binding,
    COOKIE_OPTIONS,
  ).pipe(Effect.orDie);
});

interface TakeAppConnectFlowOptions {
  readonly state: Option.Option<string>;
  readonly cookie: Option.Option<string>;
}

export const takeAppConnectFlow = Effect.fn("mcpConnect.app.takeFlow")(function* ({
  state,
  cookie,
}: TakeAppConnectFlowOptions) {
  const binding = Option.flatMap(cookie, (header) =>
    Option.fromNullable(Cookies.parseHeader(header)[MCP_APP_CONNECT_COOKIE]),
  );
  const flowState = Option.getOrUndefined(state);

  if (Option.isNone(binding) || flowState === undefined) return Option.none<AppConnectStart>();

  const flow = yield* takeOneTime({ store: mcpAppConnectFlows, id: binding.value });

  return Option.filter(flow, (found) => found.state === flowState);
});

export const redirect = (location: string) =>
  HttpServerResponse.redirect(location, { status: 302 });

const turnOf = ({ memberId, connectorId, conversationId, toolCallId }: AppConnectStart) =>
  Option.map(
    Option.all({
      conversationId: Option.fromNullable(conversationId),
      toolCallId: Option.fromNullable(toolCallId),
    }),
    (ids): AgentConnectTurn => ({ memberId, connectorId, ...ids }),
  );

export const scheduleResume = Effect.fn("mcpConnect.scheduleResume")(
  function* (
    turn: AgentConnectTurn,
    outcome: AgentConnectOutcome | { readonly outcome: "connected" },
  ) {
    const backgroundJobs = yield* BackgroundJobs;

    yield* backgroundJobs("resume-mcp-connection", {
      payload: { ...turn, ...outcome },
      idempotencyKey: resumeJobKey(turn),
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not schedule the agent turn after an MCP connection", { cause }),
  ),
);

export const appOwnerFor = (start: Option.Option<AppConnectStart>) =>
  Effect.transposeMapOption(start, appConnectOwnerOf).pipe(
    Effect.map(Option.flatten),
    Effect.tapError((cause) =>
      Effect.logWarning("Could not verify the member behind an app MCP connection", { cause }),
    ),
    Effect.orElseSucceed(() => Option.none<AppConnectOwner>()),
  );

export const beginAppConnect = Effect.fn("mcpConnect.appBegin")(function* (owner: AppConnectOwner) {
  const connect = yield* McpConnect;

  const { start } = owner;
  const turn = turnOf(start);
  const enabled = yield* integrationsEnabled({ org: owner.org, user: owner.user });

  if (!enabled) return redirect(mobileLandingUrl({}));

  return yield* connect
    .begin({
      connectorId: start.connectorId,
      memberId: start.memberId,
      userId: start.userId,
      organizationId: start.organizationId,
      scope: start.scope,
      conversationId: start.conversationId,
      toolCallId: start.toolCallId,
    })
    .pipe(
      Effect.flatMap((begun) =>
        Match.valueTags(begun, {
          Authorize: ({ authorizationUrl, state }) =>
            bindAppConnectFlow({ start, state, response: redirect(authorizationUrl) }).pipe(
              Effect.catchTag("RedisError", () =>
                Effect.fail(new McpOAuthStorageError({ store: "Redis" })),
              ),
            ),
          Ready: () =>
            Effect.transposeMapOption(turn, (waiting) =>
              scheduleResume(waiting, { outcome: "connected" }),
            ).pipe(Effect.as(redirect(mobileLandingUrl(connectedSearch(start.connectorId))))),
        }),
      ),
      Effect.catchAll((failure) =>
        Effect.logWarning("Failed to begin an app MCP connection", { failure }).pipe(
          Effect.zipRight(
            Effect.transposeMapOption(turn, (waiting) =>
              scheduleResume(waiting, agentConnectOutcomeOf(failure)),
            ),
          ),
          Effect.as(
            redirect(
              mobileLandingUrl(
                failedSearch({ connectorId: Option.some(start.connectorId), failure }),
              ),
            ),
          ),
        ),
      ),
    );
});
