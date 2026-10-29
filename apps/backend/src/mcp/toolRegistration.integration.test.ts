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
import { MCP_SESSION_HEADER, PostHogMCP } from "@posthog/mcp";
import { ReintersectSearch, StoryCollabClient } from "@reintersect/background-jobs/ai/tools";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { McpAnalytics, McpWorkspace } from "#mcp/services/index";
import { MemoryToolStubs } from "#mcp/testing/memoryToolStubs";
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
      Layer.succeed(
        StoryCollabClient,
        StoryCollabClient.make({
          read: () => Effect.die("unused"),
          write: () => Effect.die("unused"),
        }),
      ),
      MemoryToolStubs,
    ),
  ),
);

const request = (body: unknown, sessionId?: string) =>
  new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: "Bearer access-token",
      "content-type": "application/json",
      "mcp-protocol-version": "2025-06-18",
      ...(sessionId === undefined ? {} : { [MCP_SESSION_HEADER]: sessionId }),
    },
    body: JSON.stringify(body),
  });

interface ExchangeResponse {
  readonly response: Response;
  readonly body: string;
}

interface ExchangeState {
  readonly sessionId?: string;
  readonly responses: ReadonlyArray<ExchangeResponse>;
}

const exchange = (messages: readonly unknown[]) =>
  Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(McpServerRoutes, { disableLogger: true })),
    ({ handler }) =>
      Effect.reduce<unknown, ExchangeState, never, never>(
        messages,
        { sessionId: undefined, responses: [] },
        (state, message) =>
          Effect.promise(() => handler(request(message, state.sessionId))).pipe(
            Effect.flatMap((response) =>
              Effect.promise(async () => ({
                response,
                body: await response.text(),
                sessionId: response.headers.get(MCP_SESSION_HEADER) ?? state.sessionId,
              })),
            ),
            Effect.map(({ response, body, sessionId }) => ({
              sessionId,
              responses: [...state.responses, { response, body }],
            })),
          ),
      ),
    ({ dispose }) => Effect.promise(dispose),
  );

describe("MCP HTTP transport", () => {
  it("answers initialize, tools/list and tools/call over JSON-RPC", async () => {
    const { responses } = await Effect.runPromise(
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

    const [initialize, list, call] = responses.map(({ body }) => JSON.parse(body));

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
      outputSchema?: { type?: string };
    }[];

    expect(tools.map(({ name }) => name)).toEqual([
      "SearchReintersect",
      "GetCircles",
      "ListCircleBookmarks",
      "GetConversations",
      "ReadConversation",
      "ReadCircleChat",
      "ReadAppLog",
      "GetStories",
      "ReadStory",
      "SearchMemories",
      "ExploreRelations",
      "Remember",
      "Forget",
      "GetWorkspaces",
      "SetWorkspace",
      "RecallForCodingSession",
      "IngestCodingSession",
      "GetMoreTools",
    ]);
    const names = tools.map(({ name }) => name);
    expect(names).not.toContain("GetConversation");
    expect(names.filter((name) => name === "ReadConversation")).toHaveLength(1);
    expect(
      tools
        .filter(({ inputSchema }) => !inputSchema.required?.includes("context"))
        .map(({ name }) => name),
    ).toEqual([]);
    expect(tools.find(({ name }) => name === "GetCircles")?.title).toBe("Get Circles");
    expect(tools.find(({ name }) => name === "GetCircles")?.outputSchema).toMatchObject({
      type: "object",
    });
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

  it("accepts initialized notifications with the negotiated session", async () => {
    const { responses } = await Effect.runPromise(
      exchange([
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "Codex", version: "0.149.0-alpha.4.1" },
          },
        },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ]),
    );

    expect(responses[0]?.response.status).toBe(200);
    expect(responses[0]?.response.headers.get(MCP_SESSION_HEADER)).toBeTruthy();
    expect(responses[1]?.response.status).toBe(202);
    expect(responses[1]?.body).toBe("");
    expect(responses[2]?.response.status).toBe(200);
    expect(JSON.parse(responses[2]?.body ?? "")).toMatchObject({ id: 2 });
  });
});
