import { McpServer as EffectMcpServer, Tool, Toolkit } from "@effect/ai";
import { HttpLayerRouter } from "@effect/platform";
import { Server as V1Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import {
  acceptedContent,
  createMcpHandler,
  fromJsonSchema,
  inputRequired,
  McpServer as V2McpServer,
} from "@modelcontextprotocol/server";
import { Effect, Layer, Schema } from "effect";
import { MCP_RESPONSE_MAX_BYTES } from "#services/mcp/client/constants";

const QUERY_INPUT = {
  type: "object",
  properties: { query: { type: "string" } },
  required: ["query"],
} as const;

const TITLE_INPUT = {
  type: "object",
  properties: { title: { type: "string" } },
  required: ["title"],
} as const;

const ID_INPUT = {
  type: "object",
  properties: { id: { type: "string" } },
  required: ["id"],
} as const;

const EMPTY_INPUT = { type: "object", properties: {} } as const;

const CONFIRM_SCHEMA = {
  type: "object",
  properties: { confirm: { type: "boolean" } },
  required: ["confirm"],
} as const;

const textResult = (text: string) => ({ content: [{ type: "text" as const, text }] });

export const FIXTURE_TOOL_NAMES = {
  search: "search_issues",
  create: "create_issue",
  remove: "delete_issue",
  confirm: "confirm_deploy",
  report: "export_report",
} as const;

const buildV2Server = () => {
  const server = new V2McpServer(
    { name: "fixture-v2", version: "2.3.0" },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    FIXTURE_TOOL_NAMES.search,
    {
      title: "Search issues",
      description: "Search issues by text",
      inputSchema: fromJsonSchema<{ query: string }>(QUERY_INPUT),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query }) => textResult(`results for ${query}`),
  );
  server.registerTool(
    FIXTURE_TOOL_NAMES.create,
    {
      description: "Create an issue",
      inputSchema: fromJsonSchema<{ title: string }>(TITLE_INPUT),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ title }) => ({
      ...textResult(`created ${title}`),
      structuredContent: { id: "issue_1", title },
    }),
  );
  server.registerTool(
    FIXTURE_TOOL_NAMES.remove,
    {
      description: "Delete an issue",
      inputSchema: fromJsonSchema<{ id: string }>(ID_INPUT),
      annotations: { destructiveHint: true },
    },
    async ({ id }) => textResult(`deleted ${id}`),
  );
  server.registerTool(
    FIXTURE_TOOL_NAMES.confirm,
    {
      description: "Deploy after a confirmation",
      inputSchema: fromJsonSchema<Record<string, never>>(EMPTY_INPUT),
    },
    (_input, context) => {
      const confirmed = acceptedContent(
        context.mcpReq.inputResponses,
        "confirm",
        fromJsonSchema<{ confirm: boolean }>(CONFIRM_SCHEMA),
      );

      if (confirmed?.confirm === true) return textResult("deployed");

      return inputRequired({
        inputRequests: {
          confirm: inputRequired.elicit({
            message: "Deploy now?",
            requestedSchema: {
              type: "object",
              properties: { confirm: { type: "boolean" } },
              required: ["confirm"],
            },
          }),
        },
      });
    },
  );
  server.registerTool(
    FIXTURE_TOOL_NAMES.report,
    {
      description: "Export a very large report",
      inputSchema: fromJsonSchema<Record<string, never>>(EMPTY_INPUT),
      annotations: { readOnlyHint: true },
    },
    async () => textResult("x".repeat(MCP_RESPONSE_MAX_BYTES + 1)),
  );

  return server;
};

export const v2FixtureHandler = () => {
  const handler = createMcpHandler(buildV2Server, { legacy: "stateless" });

  return (request: Request, token: string) =>
    handler.fetch(request, { authInfo: { token, clientId: "reintersect", scopes: [] } });
};

const V1_TOOLS = [
  {
    name: FIXTURE_TOOL_NAMES.search,
    description: "Search issues by text",
    inputSchema: QUERY_INPUT,
    annotations: { readOnlyHint: true },
  },
  {
    name: FIXTURE_TOOL_NAMES.create,
    description: "Create an issue",
    inputSchema: TITLE_INPUT,
  },
];

export const v1FixtureHandler = () => async (request: Request) => {
  const server = new V1Server(
    { name: "fixture-v1", version: "1.29.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: V1_TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    if (params.name === FIXTURE_TOOL_NAMES.search)
      return textResult(`results for ${String(params.arguments?.query)}`);
    if (params.name === FIXTURE_TOOL_NAMES.create)
      return textResult(`created ${String(params.arguments?.title)}`);

    throw new McpError(ErrorCode.InvalidParams, `Tool ${params.name} not found`);
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);

  return transport.handleRequest(request);
};

const SearchIssues = Tool.make(FIXTURE_TOOL_NAMES.search, {
  description: "Search issues by text",
  parameters: { query: Schema.String },
  success: Schema.String,
}).annotate(Tool.Readonly, true);

const CreateIssue = Tool.make(FIXTURE_TOOL_NAMES.create, {
  description: "Create an issue",
  parameters: { title: Schema.String },
  success: Schema.String,
}).annotate(Tool.Destructive, false);

const FixtureToolkit = Toolkit.make(SearchIssues, CreateIssue);

const FixtureToolkitLive = FixtureToolkit.toLayer({
  search_issues: ({ query }) => Effect.succeed(`results for ${query}`),
  create_issue: ({ title }) => Effect.succeed(`created ${title}`),
});

export const effectFixtureHandler = Effect.acquireRelease(
  Effect.sync(() =>
    HttpLayerRouter.toWebHandler(
      Layer.mergeAll(
        EffectMcpServer.layerHttpRouter({
          name: "fixture-effect",
          version: "0.37.0",
          path: "/mcp",
        }),
        EffectMcpServer.toolkit(FixtureToolkit),
      ).pipe(Layer.provide(FixtureToolkitLive)),
      { disableLogger: true },
    ),
  ),
  ({ dispose }) => Effect.promise(dispose),
).pipe(
  Effect.map(
    ({ handler }) =>
      (request: Request) =>
        handler(request),
  ),
);
