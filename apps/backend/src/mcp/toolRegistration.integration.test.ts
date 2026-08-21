import type {
  InitializeCaptureData,
  MissingCapabilityCaptureData,
  PrepareToolListOptions,
  ToolCallCaptureData,
  ToolsListCaptureData,
} from "@posthog/mcp";
import type { ContextInjectableTool } from "#mcp/services/types";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PostHogMCP } from "@posthog/mcp";
import { ReintersectSearch } from "@reintersect/background-jobs/ai/tools";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { McpAnalytics, McpWorkspace } from "#mcp/services/index";
import { McpToolRegistration } from "#mcp/toolRegistration";
import { McpTransport } from "#mcp/transport";
import { MISSING_CAPABILITY_TOOL_NAME } from "#mcp/utils/constants";
import { BetterAuth } from "#services/index";

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const circles = [
  { id: "ccirclecirclecircle01", name: "General", description: null, emoji: "🌀", slug: "general" },
];

const session = {
  id: "token_1",
  userId: "user_1",
  clientId: "client_1",
  scopes: "openid profile email",
  accessTokenExpiresAt: new Date(Date.now() + 60_000),
};

const posthog = new PostHogMCP("phc_test", {
  disabled: true,
  missingCapabilityToolName: MISSING_CAPABILITY_TOOL_NAME,
});

const analytics = Layer.succeed(
  McpAnalytics,
  McpAnalytics.make({
    captureToolCall: (data: ToolCallCaptureData) =>
      Effect.sync(() => posthog.captureToolCall(data)),
    captureInitialize: (data: InitializeCaptureData) =>
      Effect.sync(() => posthog.captureInitialize(data)),
    captureToolsList: (data: ToolsListCaptureData) =>
      Effect.sync(() => posthog.captureToolsList(data)),
    prepareToolList: <TTool extends ContextInjectableTool>(
      tools: TTool[],
      options: PrepareToolListOptions = {},
    ) => Effect.sync(() => posthog.prepareToolList<TTool>(tools, options)),
    prepareToolCall: (name: string, args?: Record<string, unknown>) =>
      Effect.sync(() => posthog.prepareToolCall(name, args)),
    captureMissingCapability: (data: MissingCapabilityCaptureData) =>
      Effect.sync(() => posthog.captureMissingCapability(data)),
  }),
);

const McpServerRoutes = Layer.provide(McpToolRegistration, McpTransport).pipe(
  Layer.provide(
    Layer.mergeAll(
      analytics,
      Layer.succeed(BetterAuth, {
        mcp: { getSession: () => Effect.succeed(session) },
      } as unknown as BetterAuth),
      Layer.succeed(McpWorkspace, {
        resolve: () =>
          Effect.succeedSome({ userId: "user_1", memberId: "member_1", orgId: "org_1" }),
        set: () => Effect.die("unused"),
      } as unknown as McpWorkspace),
      Layer.succeed(PrismaService, {
        oAuthApplication: { findUnique: () => Effect.succeed({ name: "Claude" }) },
        mcpWorkspaceSelection: { updateMany: () => Effect.succeed({ count: 1 }) },
        team: { findMany: () => Effect.succeed(circles) },
      } as unknown as PrismaService),
      Layer.succeed(
        ReintersectSearch,
        ReintersectSearch.make({ search: () => Effect.die("unused") }),
      ),
    ),
  ),
);

const request = (body: unknown) =>
  new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: "Bearer access-token",
      "content-type": "application/json",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify(body),
  });

interface JsonRpcResponse {
  id: number;
  result: Record<string, unknown>;
}

const exchange = (messages: readonly unknown[]) =>
  Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(McpServerRoutes, { disableLogger: true })),
    ({ handler }) =>
      Effect.forEach(messages, (message) =>
        Effect.promise(() => handler(request(message))).pipe(
          Effect.flatMap((response) =>
            Effect.promise((): Promise<JsonRpcResponse> => response.json()),
          ),
        ),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );

describe("MCP HTTP transport", () => {
  it("answers initialize, tools/list and tools/call over JSON-RPC", async () => {
    const [initialize, list, call] = await Effect.runPromise(
      exchange([
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "Claude Code", version: "2.1.0" },
          },
        },
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "GetCircles",
            arguments: { context: "the user asked for their circles" },
          },
        },
      ]),
    );

    expect(initialize).toMatchObject({
      id: 1,
      result: {
        protocolVersion: "2025-06-18",
        serverInfo: { name: "Reintersect", title: "Reintersect" },
      },
    });

    const tools = list?.result.tools as {
      name: string;
      title?: string;
      annotations?: unknown;
      inputSchema: { required?: ReadonlyArray<string> };
    }[];

    expect(tools.map(({ name }) => name)).toEqual([
      "SearchReintersect",
      "GetCircles",
      "GetConversations",
      "GetConversation",
      "GetWorkspaces",
      "SetWorkspace",
      "GetMoreTools",
    ]);
    expect(
      tools
        .filter(({ inputSchema }) => !inputSchema.required?.includes("context"))
        .map(({ name }) => name),
    ).toEqual([]);
    expect(tools.find(({ name }) => name === "GetCircles")?.title).toBe("Get Circles");
    expect(tools.find(({ name }) => name === "GetCircles")?.annotations).toMatchObject({
      title: "Get Circles",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(tools.find(({ name }) => name === "GetMoreTools")?.annotations).toMatchObject({
      title: "Get More Tools",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    });

    expect(call).toMatchObject({
      id: 3,
      result: { isError: false, structuredContent: { circles } },
    });
  });
});
