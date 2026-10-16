import type { McpConnect } from "@reintersect/effect/services";
import type { Effect } from "effect";
import { appUrl } from "@reintersect/effect/utils";
import { Match, Option } from "effect";

const MCP_CONNECT_LANDING_PATH = "/settings/agents/connectors";

const MCP_CONNECT_MOBILE_LANDING = "com.reintersect.mobile:///settings/agents/connectors";

export const MCP_CONNECT_STATUS_PARAM = "mcpConnect";

export const FETCH_SITE_HEADER = "sec-fetch-site";

export type McpCompleteFailure = Effect.Effect.Error<ReturnType<McpConnect["complete"]>>;

type McpConnectFailure = Effect.Effect.Error<ReturnType<McpConnect["begin"]>> | McpCompleteFailure;

export const sameOriginPath = (returnTo: Option.Option<string>) =>
  returnTo.pipe(
    Option.flatMap((candidate) => Option.liftThrowable(() => new URL(candidate, appUrl))()),
    Option.filter((resolved) => resolved.origin === new URL(appUrl).origin),
    Option.map((resolved) => `${resolved.pathname}${resolved.search}${resolved.hash}`),
    Option.filter((path) => !path.startsWith("//")),
  );

export const landingUrl = (returnTo: Option.Option<string>, search: Record<string, string>) => {
  const url = new URL(
    Option.getOrElse(sameOriginPath(returnTo), () => MCP_CONNECT_LANDING_PATH),
    appUrl,
  );

  for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);

  return url.href;
};

export const mobileLandingUrl = (search: Record<string, string>) => {
  const url = new URL(MCP_CONNECT_MOBILE_LANDING);

  for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);

  return url.href;
};

export const connectedSearch = (connectorId: string) => ({
  [MCP_CONNECT_STATUS_PARAM]: "connected",
  connector: connectorId,
});

export const startedCrossSite = (fetchSite: Option.Option<string>) =>
  Option.contains(fetchSite, "cross-site");

export const failureReasonOf = (failure: McpConnectFailure) =>
  Match.valueTags(failure, {
    McpConnectorNotFoundError: () => "connector-not-found",
    McpConnectorUnavailableError: () => "connector-unavailable",
    McpOAuthDiscoveryError: () => "discovery-failed",
    McpOAuthRegistrationError: () => "registration-failed",
    McpOAuthStateInvalidError: () => "state-invalid",
    McpOAuthSessionMismatchError: () => "session-mismatch",
    McpOAuthIssuerMismatchError: () => "issuer-mismatch",
    McpOAuthAuthorizationDeniedError: ({ reason }) =>
      reason === "AccessDenied" ? "access-denied" : "authorization-rejected",
    McpOAuthExchangeError: () => "exchange-failed",
    McpOAuthStorageError: () => "unavailable",
  });

interface FailedSearchOptions {
  readonly connectorId: Option.Option<string>;
  readonly failure: McpConnectFailure;
}

export const failedSearch = ({ connectorId, failure }: FailedSearchOptions) => ({
  [MCP_CONNECT_STATUS_PARAM]: "failed",
  reason: failureReasonOf(failure),
  ...Option.match(connectorId, { onNone: () => ({}), onSome: (connector) => ({ connector }) }),
});

interface FailedLandingOptions extends FailedSearchOptions {
  readonly returnTo: Option.Option<string>;
}

export const failedLanding = ({ returnTo, ...options }: FailedLandingOptions) =>
  landingUrl(returnTo, failedSearch(options));

export type McpConnectFailureReason = ReturnType<typeof failureReasonOf>;

export const failureReasonSearch = (reason: McpConnectFailureReason) => ({
  [MCP_CONNECT_STATUS_PARAM]: "failed",
  reason,
});

export type AgentConnectOutcome =
  | { readonly outcome: "cancelled" }
  | { readonly outcome: "failed"; readonly reason: McpConnectFailureReason };

export const agentConnectOutcomeOf = (failure: McpConnectFailure): AgentConnectOutcome => {
  const reason = failureReasonOf(failure);

  return reason === "access-denied" ? { outcome: "cancelled" } : { outcome: "failed", reason };
};

export interface AgentConnectTurn {
  readonly memberId: string;
  readonly connectorId: string;
  readonly conversationId: string;
  readonly toolCallId: string;
}

export const resumeJobKey = ({ memberId, conversationId, toolCallId }: AgentConnectTurn) =>
  `${memberId}-${conversationId}-${toolCallId}`;

export interface PendingConnectContext {
  readonly userId: string;
  readonly memberId: string;
  readonly connectorId: string;
  readonly conversationId?: string;
  readonly toolCallId?: string;
  readonly returnTo?: string;
}

const ownPending = (pending: Option.Option<PendingConnectContext>, userId: string) =>
  Option.filter(pending, (candidate) => candidate.userId === userId);

export const pendingReturnTo = (pending: Option.Option<PendingConnectContext>, userId: string) =>
  Option.flatMap(ownPending(pending, userId), ({ returnTo }) => Option.fromNullable(returnTo));

export const pendingConnectorId = (pending: Option.Option<PendingConnectContext>, userId: string) =>
  Option.map(ownPending(pending, userId), ({ connectorId }) => connectorId);

export const pendingTurn = (
  pending: Option.Option<PendingConnectContext>,
  userId: string,
): Option.Option<AgentConnectTurn> =>
  Option.flatMap(
    ownPending(pending, userId),
    ({ memberId, connectorId, conversationId, toolCallId }) =>
      Option.map(
        Option.all({
          conversationId: Option.fromNullable(conversationId),
          toolCallId: Option.fromNullable(toolCallId),
        }),
        (turn) => ({ memberId, connectorId, ...turn }),
      ),
  );

const AUTHORIZATION_DENIAL_TO_ANALYTICS = {
  AccessDenied: "access_denied",
  Rejected: "authorization_rejected",
} as const;

const EXCHANGE_FAILURE_TO_ANALYTICS = {
  Rejected: "exchange_rejected",
  Unreachable: "unreachable",
  UnsupportedTokenType: "unsupported_token_type",
} as const;

const REGISTRATION_MODE_TO_ANALYTICS = { Static: "static", Cimd: "cimd", Dcr: "dcr" } as const;

const completeFailureReasonOf = (failure: McpCompleteFailure) =>
  Match.valueTags(failure, {
    McpOAuthStateInvalidError: () => Option.none(),
    McpOAuthSessionMismatchError: () => Option.some("session_mismatch" as const),
    McpOAuthIssuerMismatchError: () => Option.some("issuer_mismatch" as const),
    McpOAuthAuthorizationDeniedError: ({ reason }) =>
      Option.some(AUTHORIZATION_DENIAL_TO_ANALYTICS[reason]),
    McpOAuthExchangeError: ({ reason }) => Option.some(EXCHANGE_FAILURE_TO_ANALYTICS[reason]),
    McpOAuthRegistrationError: () => Option.some("registration_failed" as const),
    McpOAuthStorageError: () => Option.some("unavailable" as const),
  });

export const settledByAnotherCallback = (failure: McpCompleteFailure) =>
  Option.isNone(completeFailureReasonOf(failure));

export interface FailedConnectContext extends PendingConnectContext {
  readonly organizationId: string;
  readonly connectorKind: "app" | "custom";
  readonly client: { readonly mode: keyof typeof REGISTRATION_MODE_TO_ANALYTICS };
  readonly reconnect: boolean;
}

export const connectFailureProperties = (
  pending: FailedConnectContext,
  failure: McpCompleteFailure,
) =>
  Option.map(completeFailureReasonOf(failure), (reason) => ({
    connector_id: pending.connectorId,
    connector_kind: pending.connectorKind,
    registration_mode: REGISTRATION_MODE_TO_ANALYTICS[pending.client.mode],
    reason,
    reconnect: pending.reconnect,
    from_agent: pending.conversationId !== undefined,
  }));
