import {
  McpConnectorNotFoundError,
  McpOAuthAuthorizationDeniedError,
  McpOAuthExchangeError,
  McpOAuthIssuerMismatchError,
  McpOAuthRegistrationError,
  McpOAuthSessionMismatchError,
  McpOAuthStateInvalidError,
  McpOAuthStorageError,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  agentConnectOutcomeOf,
  connectFailureProperties,
  failedLanding,
  failureReasonOf,
  landingUrl,
  pendingConnectorId,
  pendingReturnTo,
  pendingTurn,
  resumeJobKey,
  sameOriginPath,
} from "./mcpConnect.utils";

describe("sameOriginPath", () => {
  it("keeps dashboard paths with their query and fragment", () => {
    expect(sameOriginPath(Option.some("/agents/abc?tab=chat#end"))).toEqual(
      Option.some("/agents/abc?tab=chat#end"),
    );
    expect(sameOriginPath(Option.some(new URL("/settings", appUrl).href))).toEqual(
      Option.some("/settings"),
    );
  });

  it("drops destinations on another origin", () => {
    expect(sameOriginPath(Option.some("https://evil.example/phish"))).toEqual(Option.none());
    expect(sameOriginPath(Option.some("//evil.example/phish"))).toEqual(Option.none());
    expect(sameOriginPath(Option.none())).toEqual(Option.none());
  });

  it("drops paths that normalize into a protocol-relative destination", () => {
    expect(sameOriginPath(Option.some("/x/..//evil.example/phish"))).toEqual(Option.none());
    expect(sameOriginPath(Option.some("/a/b/../..//evil.example"))).toEqual(Option.none());
  });
});

describe("landingUrl", () => {
  it("falls back to the connections settings page", () => {
    const url = new URL(landingUrl(Option.none(), { mcpConnect: "connected", connector: "c1" }));

    expect(url.origin).toBe(new URL(appUrl).origin);
    expect(url.pathname).toBe("/settings/agents/connectors");
    expect(url.searchParams.get("mcpConnect")).toBe("connected");
    expect(url.searchParams.get("connector")).toBe("c1");
  });

  it("returns members to the page that started the connection", () => {
    const url = new URL(landingUrl(Option.some("/agents/abc"), { mcpConnect: "connected" }));

    expect(url.pathname).toBe("/agents/abc");
  });
});

describe("failureReasonOf", () => {
  it("maps each failure to a closed reason without echoing provider text", () => {
    expect(failureReasonOf(new McpConnectorNotFoundError({ connectorId: "c1" }))).toBe(
      "connector-not-found",
    );
    expect(failureReasonOf(new McpOAuthIssuerMismatchError())).toBe("issuer-mismatch");
    expect(failureReasonOf(new McpOAuthAuthorizationDeniedError({ reason: "AccessDenied" }))).toBe(
      "access-denied",
    );
    expect(failureReasonOf(new McpOAuthAuthorizationDeniedError({ reason: "Rejected" }))).toBe(
      "authorization-rejected",
    );
    expect(
      new URL(
        failedLanding({
          returnTo: Option.none(),
          connectorId: Option.none(),
          failure: new McpOAuthIssuerMismatchError(),
        }),
      ).searchParams.get("reason"),
    ).toBe("issuer-mismatch");
  });
});

describe("failed connections", () => {
  const pending = Option.some({
    userId: "user-1",
    memberId: "member-1",
    connectorId: "connector-1",
    conversationId: "conversation-1",
    toolCallId: "call-1",
    returnTo: "/agents/conversation-1",
  });

  it("returns a failed connection to the page that started it with a closed reason", () => {
    const url = new URL(
      failedLanding({
        returnTo: pendingReturnTo(pending, "user-1"),
        connectorId: pendingConnectorId(pending, "user-1"),
        failure: new McpOAuthIssuerMismatchError(),
      }),
    );

    expect(url.pathname).toBe("/agents/conversation-1");
    expect(url.searchParams.get("mcpConnect")).toBe("failed");
    expect(url.searchParams.get("reason")).toBe("issuer-mismatch");
    expect(url.searchParams.get("connector")).toBe("connector-1");
  });

  it("ignores another user's pending destination, connector and turn", () => {
    const url = new URL(
      failedLanding({
        returnTo: pendingReturnTo(pending, "user-2"),
        connectorId: pendingConnectorId(pending, "user-2"),
        failure: new McpOAuthIssuerMismatchError(),
      }),
    );

    expect(pendingReturnTo(pending, "user-2")).toEqual(Option.none());
    expect(pendingConnectorId(pending, "user-2")).toEqual(Option.none());
    expect(pendingTurn(pending, "user-2")).toEqual(Option.none());
    expect(url.pathname).toBe("/settings/agents/connectors");
    expect(url.searchParams.has("connector")).toBe(false);
  });

  it("hands the agent turn back with a cancelled or failed outcome", () => {
    expect(pendingTurn(pending, "user-1")).toEqual(
      Option.some({
        memberId: "member-1",
        connectorId: "connector-1",
        conversationId: "conversation-1",
        toolCallId: "call-1",
      }),
    );
    expect(
      pendingTurn(Option.some({ userId: "user-1", memberId: "m", connectorId: "c" }), "user-1"),
    ).toEqual(Option.none());
    expect(
      agentConnectOutcomeOf(new McpOAuthAuthorizationDeniedError({ reason: "AccessDenied" })),
    ).toEqual({ outcome: "cancelled" });
    expect(agentConnectOutcomeOf(new McpConnectorNotFoundError({ connectorId: "c1" }))).toEqual({
      outcome: "failed",
      reason: "connector-not-found",
    });
  });
});

describe("resumeJobKey", () => {
  it("keys the resume per member so another member cannot claim a turn's job id", () => {
    const turn = { connectorId: "c1", conversationId: "conversation-1", toolCallId: "call-1" };

    expect(resumeJobKey({ ...turn, memberId: "owner" })).not.toBe(
      resumeJobKey({ ...turn, memberId: "intruder" }),
    );
    expect(resumeJobKey({ ...turn, memberId: "owner" })).toBe(
      resumeJobKey({ ...turn, memberId: "owner", connectorId: "c2" }),
    );
  });
});

describe("connectFailureProperties", () => {
  const pending = {
    userId: "user-1",
    memberId: "member-1",
    organizationId: "org-1",
    connectorId: "connector-1",
    connectorKind: "custom" as const,
    client: { mode: "Cimd" as const },
    reconnect: true,
    conversationId: "conversation-1",
    returnTo: "/agents/conversation-1",
  };

  it("names each terminal callback failure with a closed reason and safe identifiers", () => {
    const reasons = [
      new McpOAuthAuthorizationDeniedError({ reason: "AccessDenied" }),
      new McpOAuthAuthorizationDeniedError({ reason: "Rejected" }),
      new McpOAuthExchangeError({ reason: "Rejected" }),
      new McpOAuthExchangeError({ reason: "Unreachable" }),
      new McpOAuthExchangeError({ reason: "UnsupportedTokenType" }),
      new McpOAuthIssuerMismatchError(),
      new McpOAuthSessionMismatchError(),
      new McpOAuthRegistrationError({ reason: "Replaced" }),
      new McpOAuthStorageError({ store: "Redis" }),
    ].map((failure) =>
      Option.map(connectFailureProperties(pending, failure), ({ reason }) => reason),
    );

    expect(reasons).toEqual(
      [
        "access_denied",
        "authorization_rejected",
        "exchange_rejected",
        "unreachable",
        "unsupported_token_type",
        "issuer_mismatch",
        "session_mismatch",
        "registration_failed",
        "unavailable",
      ].map(Option.some),
    );
    expect(
      connectFailureProperties(pending, new McpOAuthExchangeError({ reason: "Unreachable" })),
    ).toEqual(
      Option.some({
        connector_id: "connector-1",
        connector_kind: "custom",
        registration_mode: "cimd",
        reason: "unreachable",
        reconnect: true,
        from_agent: true,
      }),
    );
  });

  it("records nothing when another request already took the pending connection", () => {
    expect(connectFailureProperties(pending, new McpOAuthStateInvalidError())).toEqual(
      Option.none(),
    );
  });
});
