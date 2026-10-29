import type { CallToolResult, Tool as McpTool } from "@effect/ai/McpSchema";
import type {
  InitializeCaptureData,
  MissingCapabilityCaptureData,
  PrepareToolListOptions,
  ToolCallCaptureData,
  ToolsListCaptureData,
} from "@posthog/mcp";
import type { ContextInjectableTool } from "#mcp/services/types";
import type { McpPrincipal } from "#mcp/types";
import { McpServer } from "@effect/ai";
import { describe, expect, it, vi } from "@effect/vitest";
import { PostHogMCP } from "@posthog/mcp";
import {
  ReadConversation,
  ReintersectSearch,
  StoryCollabClient,
} from "@reintersect/background-jobs/ai/tools";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option, Schema } from "effect";
import { MCP_ICONS } from "#mcp/icons";
import { currentMcpPrincipal } from "#mcp/principal";
import { McpAnalytics, McpWorkspace } from "#mcp/services/index";
import { MemoryToolStubs } from "#mcp/testing/memoryToolStubs";
import { McpToolRegistration } from "#mcp/toolRegistration";
import { MISSING_CAPABILITY_TOOL_NAME } from "#mcp/utils/constants";

interface RegisteredTool {
  tool: McpTool;
  handle: (payload: Record<string, unknown>) => Effect.Effect<CallToolResult>;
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

const circles = [
  {
    id: "ccirclecirclecircle01",
    name: "General",
    description: null,
    emoji: "🌀",
    slug: "general",
    url: `${appUrl}/circles/general`,
  },
];

interface BuildRegistrationOptions {
  listCircles?: () => Effect.Effect<typeof circles, never>;
  prisma?: PrismaService;
}

const buildRegistration = ({
  listCircles = () => Effect.succeed(circles),
  prisma: prismaService,
}: BuildRegistrationOptions = {}) => {
  const registered: RegisteredTool[] = [];
  const posthog = new PostHogMCP("phc_test", {
    disabled: true,
    missingCapabilityToolName: MISSING_CAPABILITY_TOOL_NAME,
  });

  const registry = Layer.succeed(McpServer.McpServer, {
    tools: [],
    addTool: (options: RegisteredTool) =>
      Effect.sync(() => {
        registered.push(options);
      }),
  } as unknown as McpServer.McpServer["Type"]);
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
  const prisma = Layer.succeed(
    PrismaService,
    prismaService ?? ({ team: { findMany: listCircles } } as unknown as PrismaService),
  );
  const workspace = Layer.succeed(McpWorkspace, {
    resolve: () => Effect.succeedNone,
    set: () => Effect.die("unused"),
  } as unknown as McpWorkspace);
  const search = Layer.succeed(
    ReintersectSearch,
    ReintersectSearch.make({ search: () => Effect.die("unused") }),
  );
  const storyCollab = Layer.succeed(
    StoryCollabClient,
    StoryCollabClient.make({ read: () => Effect.die("unused"), write: () => Effect.die("unused") }),
  );

  const layer = McpToolRegistration.pipe(
    Layer.provide(
      Layer.mergeAll(registry, analytics, prisma, workspace, search, storyCollab, MemoryToolStubs),
    ),
  );

  return { registered, posthog, layer };
};

const mustFind = (registered: RegisteredTool[], name: string) => {
  const entry = registered.find((candidate) => candidate.tool.name === name);

  if (!entry) {
    throw new Error(`Tool ${name} was not registered`);
  }

  return entry;
};

const withPrincipal =
  (value: McpPrincipal | null) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.locally(effect, currentMcpPrincipal, Option.fromNullable(value));

interface AgentMessageQuery {
  readonly where: {
    readonly conversationId: string;
    readonly id?: { readonly in: ReadonlyArray<string> };
    readonly OR?: ReadonlyArray<{
      readonly createdAt: Date | { readonly gt?: Date; readonly lt?: Date };
    }>;
  };
}

const selectAgentMessageRows = <Row extends { readonly createdAt: Date; readonly id: string }>(
  rows: ReadonlyArray<Row>,
  query: AgentMessageQuery,
) => {
  const ids = query.where.id?.in;
  if (ids !== undefined) return rows.filter(({ id }) => ids.includes(id));

  const bounds = query.where.OR?.[0]?.createdAt;
  if (bounds === undefined || bounds instanceof Date) return [];

  const before = bounds.lt;
  if (before !== undefined) return rows.filter(({ createdAt }) => createdAt < before);

  const after = bounds.gt;
  return after === undefined ? [] : rows.filter(({ createdAt }) => createdAt > after);
};

describe("McpToolRegistration", () => {
  it.scoped("advertises every tool with an injected required context parameter", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      const names = registered.map(({ tool }) => tool.name);

      expect(names).toEqual([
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
      expect(names).not.toContain("GetConversation");
      expect(names.filter((name) => name === "ReadConversation")).toHaveLength(1);

      for (const name of ["GetWorkspaces", "GetCircles"]) {
        const { tool } = registered.find((entry) => entry.tool.name === name) ?? {};
        const inputSchema = tool?.inputSchema as {
          properties: Record<string, unknown>;
          required: string[];
          additionalProperties?: boolean;
        };

        expect(inputSchema.properties.context).toMatchObject({ type: "string" });
        expect(inputSchema.required).toContain("context");
        expect(inputSchema.additionalProperties).toBeUndefined();
      }

      const conversationsInput = mustFind(registered, "GetConversations").tool.inputSchema as {
        properties: Record<string, unknown>;
        required: string[];
      };
      expect(conversationsInput.required).not.toContain("cursor");
      expect(conversationsInput.properties.cursor).toMatchObject({
        anyOf: expect.arrayContaining([
          expect.objectContaining({ type: "string" }),
          expect.objectContaining({ type: "null" }),
        ]),
      });

      const readerInput = mustFind(registered, "ReadConversation").tool.inputSchema as {
        properties: Record<string, unknown>;
        required: string[];
      };
      expect(readerInput.required).toContain("conversationId");
      expect(readerInput.required).toContain("position");
      const positionSchema = JSON.stringify(readerInput.properties.position);
      for (const kind of ["start", "latest", "around", "before", "after"]) {
        expect(positionSchema).toContain(`"${kind}"`);
      }
      expect(positionSchema).toContain("messageId");
      expect(readerInput.properties.limit).toMatchObject({
        type: "integer",
        minimum: 1,
        maximum: 50,
      });
      expect(readerInput.properties).not.toHaveProperty("includeMessages");
    }),
  );

  it("requires one of the five valid ReadConversation positions", () => {
    const decode = Schema.decodeUnknownEither(ReadConversation.parametersSchema);
    const conversation = { conversationId: "conversation-1" };
    const positions = [
      { kind: "start" },
      { kind: "latest" },
      { kind: "around", messageId: "message-1" },
      { kind: "before", messageId: "message-1" },
      { kind: "after", messageId: "message-1" },
    ] as const;

    expect(decode(conversation)._tag).toBe("Left");
    expect(decode({ ...conversation, position: { kind: "around" } })._tag).toBe("Left");
    for (const position of positions) {
      expect(decode({ ...conversation, position })._tag).toBe("Right");
    }
    expect(decode({ ...conversation, position: positions[0], limit: 1 })._tag).toBe("Right");
    expect(decode({ ...conversation, position: positions[0], limit: 50 })._tag).toBe("Right");
    expect(decode({ ...conversation, position: positions[0], limit: 0 })._tag).toBe("Left");
    expect(decode({ ...conversation, position: positions[0], limit: 51 })._tag).toBe("Left");
  });

  it.scoped("asks a client for nothing that only a direct conversation can use", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      const inputs = JSON.stringify(registered.map(({ tool }) => tool.inputSchema));

      expect(inputs).toContain("importedMessage");
      expect(inputs).not.toContain("directMessage");
      expect(inputs).not.toContain('"pair"');
    }),
  );

  it.scoped("advertises the annotated hints of every real tool", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      for (const name of ["GetCircles", "SetWorkspace"]) {
        expect(mustFind(registered, name).tool.annotations).toMatchObject({
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        });
      }

      expect(mustFind(registered, "GetCircles").tool.annotations).toMatchObject({
        title: "Get Circles",
        readOnlyHint: true,
      });
      expect(mustFind(registered, "SetWorkspace").tool.annotations).toMatchObject({
        title: "Set Workspace",
        readOnlyHint: false,
      });
    }),
  );

  it.scoped("advertises a title, status text and icons on every tool", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      for (const { tool } of registered) {
        expect(tool.title, tool.name).toEqual(expect.any(String));
        expect(tool.icons, tool.name).toEqual(MCP_ICONS);
        expect(tool._meta, tool.name).toEqual({
          "openai/toolInvocation/invoking": expect.any(String),
          "openai/toolInvocation/invoked": expect.any(String),
        });
      }

      expect(mustFind(registered, "SearchReintersect").tool._meta).toEqual({
        "openai/toolInvocation/invoking": "Searching Reintersect",
        "openai/toolInvocation/invoked": "Searched Reintersect",
      });
      expect(mustFind(registered, MISSING_CAPABILITY_TOOL_NAME).tool.title).toBe("Get More Tools");
    }),
  );

  it.scoped("declares the output schema of every real tool from its success schema", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      for (const { tool } of registered.filter(
        (entry) => entry.tool.name !== MISSING_CAPABILITY_TOOL_NAME,
      )) {
        expect(tool.outputSchema, tool.name).toMatchObject({ type: "object" });
      }

      expect(mustFind(registered, "GetCircles").tool.outputSchema).toMatchObject({
        type: "object",
        properties: { circles: { type: "array" } },
        required: ["circles"],
      });
      const readerOutput = mustFind(registered, "ReadConversation").tool.outputSchema as {
        properties: Record<string, unknown>;
      };

      for (const property of [
        "id",
        "kind",
        "title",
        "content",
        "circle",
        "messages",
        "messageCount",
        "previous",
        "next",
        "url",
      ]) {
        expect(readerOutput.properties).toHaveProperty(property);
      }
      const outputRequired = mustFind(registered, "ReadConversation").tool.outputSchema as {
        required: string[];
      };
      expect(outputRequired.required).toEqual(
        expect.arrayContaining(["messages", "previous", "next"]),
      );
      expect(readerOutput.properties.kind).toMatchObject({ enum: ["post", "agent"] });
      expect(JSON.stringify(readerOutput.properties.circle)).toContain('"null"');
      expect(JSON.stringify(readerOutput.properties.previous)).toContain('"null"');
      expect(JSON.stringify(readerOutput.properties.next)).toContain('"null"');
      expect(readerOutput.properties).not.toHaveProperty("hasEarlier");
      expect(readerOutput.properties).not.toHaveProperty("hasLater");
      expect(readerOutput.properties).not.toHaveProperty("beforeCursor");
      expect(readerOutput.properties).not.toHaveProperty("afterCursor");
      expect(readerOutput.properties).not.toHaveProperty("replies");
      expect(mustFind(registered, MISSING_CAPABILITY_TOOL_NAME).tool.outputSchema).toBeUndefined();
    }),
  );

  it.scoped("strips the context argument and captures the intent on tool calls", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const getCircles = mustFind(registered, "GetCircles");
      const result = yield* getCircles
        .handle({ context: "the user asked for their circles" })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(false);
      expect(result.structuredContent).toEqual({ circles });
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "GetCircles",
          intent: "the user asked for their circles",
          intentSource: "context_parameter",
          isError: false,
          distinctId: "user_1",
          sessionId: "ses_1",
          groups: { organization: "org_1" },
        }),
      );
    }),
  );

  it.scoped("fails workspace-scoped tools with guidance when no workspace is bound", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const getCircles = mustFind(registered, "GetCircles");
      const result = yield* getCircles
        .handle({ context: "listing circles" })
        .pipe(withPrincipal({ ...principal, workspace: null }));

      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).toContain("SetWorkspace");
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true, errorType: "no_workspace" }),
      );
    }),
  );

  it.scoped("records missing capabilities reported through GetMoreTools", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureMissingCapability = vi.spyOn(posthog, "captureMissingCapability");

      yield* Layer.build(layer);

      const getMoreTools = mustFind(registered, "GetMoreTools");
      const result = yield* getMoreTools
        .handle({ context: "I need a tool that searches conversations" })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(false);
      expect(captureMissingCapability).toHaveBeenCalledWith(
        expect.objectContaining({
          context: "I need a tool that searches conversations",
          distinctId: "user_1",
        }),
      );
    }),
  );

  it.scoped("reports handler defects as failed tool calls", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration({
        listCircles: () => Effect.die(new Error("the database exploded")),
      });
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const getCircles = mustFind(registered, "GetCircles");
      const result = yield* getCircles
        .handle({ context: "listing circles" })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).not.toContain("database exploded");
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true, errorType: "defect" }),
      );
    }),
  );

  it.scoped("returns encoded ReadConversation failures to MCP clients", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration({
        prisma: {
          teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
          memberAgentConversation: { findFirst: () => Effect.succeed(null) },
        } as unknown as PrismaService,
      });

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "ReadConversation")
        .handle({
          context: "open the conversation",
          conversationId: "conversation-missing",
          position: { kind: "latest" },
        })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(true);
      expect(result.structuredContent).toEqual({
        _tag: "ConversationNotFoundError",
        conversationId: "conversation-missing",
        guidance:
          "Conversation conversation-missing was not found or is not accessible. Check the ID with SearchReintersect or GetConversations.",
      });
    }),
  );

  it.scoped("asks an MCP client which circle's chat or Apps log to read", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      const chat = yield* mustFind(registered, "ReadCircleChat")
        .handle({ context: "catch me up", from: "lastRead" })
        .pipe(withPrincipal(principal));
      const appLog = yield* mustFind(registered, "ReadAppLog")
        .handle({ context: "what did the apps post today" })
        .pipe(withPrincipal(principal));

      for (const result of [chat, appLog]) {
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ _tag: "CircleReadInputError" });
        expect(JSON.stringify(result.structuredContent)).toContain("circleId");
      }
    }),
  );

  it.scoped("opens a conversation with tray attachments", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration({
        prisma: {
          teamMessageBoardPost: {
            findUnique: () =>
              Effect.succeed({
                id: "conversation-from-search",
                title: { type: "doc", content: [] },
                content: { type: "doc", content: [] },
                createdAt: new Date("2026-08-27T17:00:00.000Z"),
                updatedAt: new Date("2026-08-27T17:01:00.000Z"),
                legacyCommentCount: 0,
                legacyEventCount: 0,
                legacyAppEventCount: 0,
                lastAppActivityAt: null,
                counts: {
                  commentCount: 1,
                  eventCount: 1,
                  appEventCount: 0,
                  lastAppEventAt: null,
                  updatedAt: new Date("2026-08-27T17:01:00.000Z"),
                },
                fromChat: false,
                author: {
                  id: "member-ada",
                  kind: "member",
                  displayName: null,
                  avatarUrl: null,
                  member: {
                    id: "member-ada",
                    userId: "user-ada",
                    organizationId: "organization-id",
                    user: { firstName: "Ada", lastName: "Lovelace", name: null, image: null },
                  },
                  appStream: null,
                },
                team: circles[0],
                currentDecision: null,
              }),
          },
          teamMessageBoardPostComment: {
            findMany: () =>
              Effect.succeed([
                {
                  id: "reply-1",
                  repliesToId: null,
                  content: { type: "doc", content: [] },
                  createdAt: new Date("2026-08-27T17:01:00.000Z"),
                  author: {
                    id: "member-grace",
                    kind: "member",
                    displayName: null,
                    avatarUrl: null,
                    member: {
                      id: "member-grace",
                      userId: "user-grace",
                      organizationId: "organization-id",
                      user: { firstName: "Grace", lastName: "Hopper", name: null, image: null },
                    },
                    appStream: null,
                  },
                },
              ]),
          },
          fileUpload: {
            findMany: () =>
              Effect.succeed([
                {
                  id: "reply-attachment",
                  fileName: "diagram.png",
                  mimeType: "image/png",
                  fileSize: 1024,
                  uploadLocation: "Comment",
                  locationId: "reply-1",
                  commentId: "reply-1",
                },
              ]),
          },
          teamMessageBoardPostReaction: { findMany: () => Effect.succeed([]) },
          teamMessageBoardPostCommentReaction: { findMany: () => Effect.succeed([]) },
          postReplyHint: { findMany: () => Effect.succeed([]) },
          proactiveMessage: { findMany: () => Effect.succeed([]) },
          referenceContext: { findMany: () => Effect.succeed([]) },
        } as unknown as PrismaService,
      });

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "ReadConversation")
        .handle({
          context: "open the conversation returned by search",
          conversationId: "conversation-from-search",
          position: { kind: "start" },
        })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(false);
      expect(result.structuredContent).toMatchObject({
        id: "conversation-from-search",
        kind: "post",
        messageCount: 1,
        previous: null,
        next: null,
        messages: [
          {
            id: "reply-1",
            attachments: [
              {
                assetId: "reply-attachment",
                fileName: "diagram.png",
                mediaCategory: "image",
                fileSize: 1024,
              },
            ],
          },
        ],
      });
    }),
  );

  it.scoped("opens an authorized agent conversation for an MCP client", () =>
    Effect.gen(function* () {
      const { workspace } = principal;
      if (workspace === null) {
        throw new Error("The MCP test principal needs an active workspace.");
      }

      const firstAt = new Date("2026-09-01T10:01:00.000Z");
      const secondAt = new Date("2026-09-01T10:02:00.000Z");
      const thirdAt = new Date("2026-09-01T10:03:00.000Z");
      const fourthAt = new Date("2026-09-01T10:04:00.000Z");
      const fifthAt = new Date("2026-09-01T10:05:00.000Z");
      const findAgentConversation = vi.fn(() =>
        Effect.succeed({
          id: "agent-conversation-from-search",
          title: "Deploy plan",
          createdAt: firstAt,
          _count: { userMessages: 3, assistantMessages: 2 },
        }),
      );
      const findUserMessageAnchor = vi.fn(
        ({ where }: { where: { conversationId: string; id: string } }) =>
          Effect.succeed(
            where.id === "user-message-3" ? { id: "user-message-3", createdAt: thirdAt } : null,
          ),
      );
      const findAssistantMessageAnchor = vi.fn(() => Effect.succeed(null));
      const userMessages = [
        {
          id: "user-message-1",
          createdAt: firstAt,
          content: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Earlier question" }] }],
          },
          author: {
            id: "member-author",
            user: { firstName: "Ada", lastName: "Lovelace", name: null },
          },
          attachments: [],
        },
        {
          id: "user-message-3",
          createdAt: thirdAt,
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "MCP caller message" }] },
            ],
          },
          author: {
            id: "member-author",
            user: { firstName: "Ada", lastName: "Lovelace", name: null },
          },
          attachments: [],
        },
        {
          id: "user-message-5",
          createdAt: fifthAt,
          content: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Later question" }] }],
          },
          author: {
            id: "member-author",
            user: { firstName: "Ada", lastName: "Lovelace", name: null },
          },
          attachments: [],
        },
      ];
      const assistantMessages = [
        {
          id: "assistant-message-2",
          createdAt: secondAt,
          segments: [{ part: { type: "text", text: "Earlier answer" } }],
          attachments: [],
        },
        {
          id: "assistant-message-4",
          createdAt: fourthAt,
          segments: [{ part: { type: "text", text: "Later answer" } }],
          attachments: [],
        },
      ];
      const { registered, layer } = buildRegistration({
        prisma: {
          teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
          memberAgentConversation: { findFirst: findAgentConversation },
          memberAgentConversationUserMessage: {
            findFirst: findUserMessageAnchor,
            findMany: (query: AgentMessageQuery) =>
              Effect.succeed(selectAgentMessageRows(userMessages, query)),
          },
          memberAgentConversationAssistantMessage: {
            findFirst: findAssistantMessageAnchor,
            findMany: (query: AgentMessageQuery) =>
              Effect.succeed(selectAgentMessageRows(assistantMessages, query)),
          },
        } as unknown as PrismaService,
      });

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "ReadConversation")
        .handle({
          context: "open the agent conversation returned by search",
          conversationId: "agent-conversation-from-search",
          position: { kind: "around", messageId: "user-message-3" },
          limit: 3,
        })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(false);
      expect(result.structuredContent).toMatchObject({
        id: "agent-conversation-from-search",
        kind: "agent",
        messageCount: 5,
        previous: { kind: "before", messageId: "assistant-message-2" },
        next: { kind: "after", messageId: "assistant-message-4" },
        messages: [
          { id: "assistant-message-2", role: "agent", content: "Earlier answer" },
          {
            id: "user-message-3",
            role: "person",
            authorMemberId: "member-author",
            content: "MCP caller message",
          },
          { id: "assistant-message-4", role: "agent", content: "Later answer" },
        ],
      });
      expect(findAgentConversation).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "agent-conversation-from-search",
            deletedAt: null,
            parentId: null,
            organizationId: workspace.orgId,
            OR: expect.arrayContaining([
              { memberId: workspace.memberId },
              { participants: { some: { memberId: workspace.memberId } } },
              { sharedWithMembers: { some: { memberId: workspace.memberId } } },
            ]),
          }),
        }),
      );
    }),
  );

  it.scoped("redacts internal ReadConversation failures for MCP clients", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration({
        prisma: {
          teamMessageBoardPost: {
            findUnique: () =>
              Effect.fail({
                _tag: "DatabaseFailure",
                detail: "database credentials leaked",
              } as const),
          },
        } as unknown as PrismaService,
      });

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "ReadConversation")
        .handle({
          context: "open the conversation",
          conversationId: "conversation-1",
          position: { kind: "latest" },
        })
        .pipe(withPrincipal(principal));

      expect(result.isError).toBe(true);
      expect(result.structuredContent).toEqual({
        _tag: "ToolExecutionFailedError",
        guidance:
          "This tool hit an internal Reintersect error and could not complete. This is not the user's fault; you may retry once or continue without the tool.",
      });
      expect(JSON.stringify(result.structuredContent)).not.toContain("database credentials leaked");
    }),
  );

  it.scoped("rejects tool calls without an authenticated principal", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      const getCircles = mustFind(registered, "GetCircles");
      const result = yield* getCircles.handle({ context: "hello" }).pipe(withPrincipal(null));

      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).toContain("Unauthenticated");
    }),
  );
});

describe("McpToolRegistration with an API key", () => {
  it.scoped("refuses a writing tool for a read-only key before touching its handler", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "Forget")
        .handle({ context: "forgetting a fact", memoryId: "memory_1" })
        .pipe(withPrincipal({ ...principal, apiKeyAccess: "read" }));

      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).toContain("read-only");
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({ isError: true, errorType: "read_only_api_key" }),
      );
    }),
  );

  it.scoped("lets a read-only key call read-only tools", () =>
    Effect.gen(function* () {
      const { registered, layer } = buildRegistration();

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "GetCircles")
        .handle({ context: "listing circles" })
        .pipe(withPrincipal({ ...principal, apiKeyAccess: "read" }));

      expect(result.isError).toBe(false);
    }),
  );
});

const recallPrincipal: McpPrincipal = {
  ...principal,
  clientId: "reintersect-agent",
  scopes: "recall",
  apiKeyAccess: "read",
  allowedTools: ["RecallForCodingSession"],
};

describe("McpToolRegistration with an agent recall token", () => {
  it.scoped("runs a tool on the principal's allowlist", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "RecallForCodingSession")
        .handle({ context: "starting a coding session", prompt: "starting a session" })
        .pipe(withPrincipal(recallPrincipal));

      expect(result.isError).toBe(false);
      expect(result.structuredContent).toMatchObject({ scopeKey: "org_1:member_1" });
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({ toolName: "RecallForCodingSession", isError: false }),
      );
    }),
  );

  it.scoped("refuses a tool outside the allowlist before touching its handler", () =>
    Effect.gen(function* () {
      const listCircles = vi.fn(() => Effect.succeed(circles));
      const { registered, posthog, layer } = buildRegistration({ listCircles });
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, "GetCircles")
        .handle({ context: "listing circles" })
        .pipe(withPrincipal(recallPrincipal));

      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.structuredContent)).toContain("limited to specific tools");
      expect(listCircles).not.toHaveBeenCalled();
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "GetCircles",
          isError: true,
          errorType: "tool_not_allowed",
        }),
      );
    }),
  );

  it.scoped("refuses GetMoreTools without recording a missing capability", () =>
    Effect.gen(function* () {
      const { registered, posthog, layer } = buildRegistration();
      const captureToolCall = vi.spyOn(posthog, "captureToolCall");
      const captureMissingCapability = vi.spyOn(posthog, "captureMissingCapability");

      yield* Layer.build(layer);

      const result = yield* mustFind(registered, MISSING_CAPABILITY_TOOL_NAME)
        .handle({ context: "I need a tool that writes memories" })
        .pipe(withPrincipal(recallPrincipal));

      expect(result.isError).toBe(true);
      expect(captureMissingCapability).not.toHaveBeenCalled();
      expect(captureToolCall).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: MISSING_CAPABILITY_TOOL_NAME,
          isError: true,
          errorType: "tool_not_allowed",
        }),
      );
    }),
  );
});
