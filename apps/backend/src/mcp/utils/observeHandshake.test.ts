import type {
  InitializeCaptureData,
  MissingCapabilityCaptureData,
  ToolCallCaptureData,
  ToolsListCaptureData,
} from "@posthog/mcp";
import type { ContextInjectableTool } from "#mcp/services/types";
import type { McpPrincipal } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { McpAnalytics } from "#mcp/services/analytics";
import { observeHandshake } from "#mcp/utils/observeHandshake";
import { readJsonRpcMessages } from "#mcp/utils/readJsonRpcMessages";

interface Recorded {
  initialize: InitializeCaptureData[];
  toolsList: ToolsListCaptureData[];
  toolCall: ToolCallCaptureData[];
  missingCapability: MissingCapabilityCaptureData[];
}

const principal: McpPrincipal = {
  userId: "user_1",
  clientId: "client_1",
  clientName: "Claude",
  clientVersion: "2.1.0",
  sessionId: "ses_1",
  tokenId: "token_1",
  scopes: "openid profile email",
  protocolVersion: "2025-06-18",
  clientUserAgent: null,
  vendorClient: null,
  apiKeyAccess: null,
  allowedTools: null,
  workspace: { userId: "user_1", memberId: "member_1", orgId: "org_1" },
};

const analyticsLayer = (recorded: Recorded) =>
  Layer.succeed(
    McpAnalytics,
    McpAnalytics.make({
      captureToolCall: (data: ToolCallCaptureData) =>
        Effect.sync(() => {
          recorded.toolCall.push(data);
        }),
      captureInitialize: (data: InitializeCaptureData) =>
        Effect.sync(() => {
          recorded.initialize.push(data);
        }),
      captureToolsList: (data: ToolsListCaptureData) =>
        Effect.sync(() => {
          recorded.toolsList.push(data);
        }),
      prepareToolList: <TTool extends ContextInjectableTool>(tools: TTool[]) =>
        Effect.succeed(tools),
      prepareToolCall: (_name: string, args?: Record<string, unknown>) =>
        Effect.succeed({ args, isMissingCapability: false }),
      captureMissingCapability: (data: MissingCapabilityCaptureData) =>
        Effect.sync(() => {
          recorded.missingCapability.push(data);
        }),
    }),
  );

const observe = (body: unknown) =>
  Effect.gen(function* () {
    const recorded: Recorded = {
      initialize: [],
      toolsList: [],
      toolCall: [],
      missingCapability: [],
    };

    const messages = yield* readJsonRpcMessages.pipe(
      Effect.provideService(
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(
          new Request("http://localhost/mcp", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        ),
      ),
    );

    yield* observeHandshake(principal, messages).pipe(Effect.provide(analyticsLayer(recorded)));

    return recorded;
  }).pipe(Effect.scoped);

describe("observeHandshake", () => {
  it.effect("captures the initialize handshake with the reported client info", () =>
    Effect.gen(function* () {
      const recorded = yield* observe({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          clientInfo: { name: "Claude Code", version: "2.1.0" },
        },
      });

      expect(recorded.initialize).toHaveLength(1);
      expect(recorded.initialize[0]).toMatchObject({
        distinctId: "user_1",
        sessionId: "ses_1",
        clientName: "Claude Code",
        clientVersion: "2.1.0",
        protocolVersion: "2025-06-18",
        groups: { organization: "org_1" },
      });
      expect(recorded.toolsList).toHaveLength(0);
    }),
  );

  it.effect("captures the advertised tool names on tools/list", () =>
    Effect.gen(function* () {
      const recorded = yield* observe({ jsonrpc: "2.0", id: 2, method: "tools/list" });

      expect(recorded.toolsList).toHaveLength(1);
      expect(recorded.toolsList[0]?.toolNames).toContain("GetCircles");
      expect(recorded.toolsList[0]?.toolNames).toContain("GetMoreTools");
      expect(recorded.initialize).toHaveLength(0);
    }),
  );

  it.effect("ignores requests that are not part of the handshake", () =>
    Effect.gen(function* () {
      const recorded = yield* observe({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "GetCircles" },
      });

      expect(recorded.initialize).toHaveLength(0);
      expect(recorded.toolsList).toHaveLength(0);
    }),
  );
});
