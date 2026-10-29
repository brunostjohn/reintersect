import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { Tool } from "ai";
import type { SlowCallHandoff } from "./ledgerTypes";
import type {
  CircleAgentToolCapabilities,
  CircleAudience,
  DirectAgentToolOffers,
} from "./toolkitTypes";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  AnalyticsService,
  ConnectedToolExecuteCatalog,
  ConnectorResources,
  MeilisearchService,
  RedisClientService,
  S3Service,
  WebReferences,
} from "@reintersect/effect/services";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { ServerZero } from "@reintersect/zero/server";
import { createAllDbsLayer, seedIntegrationBlock, seedPost } from "@reintersect/zero/test";
import { asSchema, jsonSchema, tool } from "ai";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Order,
  Ref,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { Audience } from "#ai/tools/audience";
import { CAPABILITY_GUIDE } from "#ai/tools/capabilityGuide";
import { CodingToolkit } from "#ai/tools/coding/tools";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { PageRender } from "#services/pageRender";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoMedia } from "#services/videoMedia";
import { StoryCollabClient } from "#stories/collab/client";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { CircleAgentCheckBackScheduling } from "./checkBackTypes";
import { TOOL_TIMEOUT } from "./ledgerTools";
import { makeOutcomeTools } from "./outcomeTools";
import { buildCircleAgentTools } from "./toolkit";
import { CircleAgentToolPlace } from "./toolkitTypes";
import { CIRCLE_AGENT_ACTION_STORE } from "./turnState";

vi.mock("#circleAgent/dmReach/modelOutput", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    dmReachImagesModelOutput: () =>
      EffectRuntime.succeed({ type: "text", value: "Read with the pair audience" }),
  };
});

const TEST_TIMEOUT = { timeout: 30_000 };

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const NO_SLOW_CALL_HANDOFF = () => Effect.succeed(false);

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const BRUNO_ACTOR = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  personalConnections: true,
};

const notepadTurn = (mode: CircleAgentTrigger) => ({
  turnId: "turn-1",
  organizationId: REINTERSECT_ORG_ID,
  circleId: ALL_HANDS_TEAM_ID,
  visibility: "public" as const,
  external: false,
  connected: false,
  audienceAllPublic: true,
  trigger: mode,
  asker: Option.some({ memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID }),
  timeZone: null,
  postId: Option.some("post-1"),
});

const PERSON_NOTEPAD_TOOLS = [
  "NoteWrite",
  "NoteUpdate",
  "NoteDone",
  "CreateRoutine",
  "CancelRoutine",
  "CreateWatch",
  "CancelWatch",
];

const NOTE_TOOLS = ["NoteWrite", "NoteUpdate", "NoteDone"];

const READ_TOOLS = [
  "ReadCapabilityGuide",
  "SearchReintersect",
  "GetCircles",
  "ListCircleBookmarks",
  "GetConversations",
  "ReadConversation",
  "ReadCircleChat",
  "ReadAppLog",
  "GetStories",
  "ReadStory",
  "ViewLink",
  "FindInLink",
  "ViewAsset",
  "FindInAsset",
  "RenderAssetPage",
  "WaitForVideo",
  "GetCalls",
  "GetCall",
  "ReadCallTranscript",
  "ReadCallChat",
  "ListEmojis",
  "LookupEmoji",
];

const MEMORY_READ_TOOLS = ["SearchMemories", "ExploreRelations"];

const MEMORY_EXTRAS_TOOLS = ["FindPeople"];

const MEMORY_WRITE_TOOLS = ["Remember", "Forget"];

const CONNECTION_TOOLS = [
  "SearchConnectorTools",
  "GetConnectorToolSchemas",
  "ExecuteConnectorTools",
];

const NEVER_INCLUDED = [
  "GetRecentActivity",
  "SearchConversations",
  "GetConversation",
  "PromoteMemory",
  "CheckConnections",
  "TaskComplete",
  "TaskFailed",
  "ReportProgress",
  "SetTodos",
  "AddTodo",
  "MarkTodoDone",
  "UpdateTodoStatus",
  "GetComponentDetails",
  ...Object.keys(CodingToolkit.tools),
];

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const circleAudience = (circleId: string, sourcePostId: string) =>
  Audience.Circle({
    circleId,
    allowedCircleIds: [circleId],
    sourcePostId,
    sourceReplyId: Option.none(),
  });

const ALL_HANDS_AUDIENCE = circleAudience(ALL_HANDS_TEAM_ID, ALL_HANDS_DISCUSSION_POST_ID);

const ALL_CAPABILITIES = { memory: true, memoryExtras: true, decisions: true, pin: true };

const NO_CAPABILITIES = { memory: false, memoryExtras: false, decisions: false, pin: false };

const AGENT_REPLY = { replyId: "agent-reply", threadRootId: null };

const memoryFact = (id: string, scope: MemoryScope): RetrievedMemory => ({
  id,
  text: `Fact ${id}`,
  kind: "knowledge",
  salience: "useful",
  entities: [],
  scope,
  aboutMemberId: null,
  createdAt: new Date("2026-09-01T10:00:00Z"),
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
});

const stubTool = () =>
  tool({ inputSchema: jsonSchema({ type: "object" }), execute: async () => ({ ok: true }) });

const CALL_TOOLS = { ScheduleCall: stubTool() };

const CONNECTIONS = Option.some({
  SearchConnectorTools: stubTool(),
  GetConnectorToolSchemas: stubTool(),
  ExecuteConnectorTools: stubTool(),
});

const toolServices = (agentMemory: unknown) =>
  Layer.mergeAll(
    MemorySchedulingNoop,
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({ capture: () => Effect.void }),
    } as never),
    Layer.succeed(ReintersectSearch, {} as never),
    Layer.succeed(S3Service, {} as never),
    Layer.succeed(WebReferences, {} as never),
    Layer.succeed(MeilisearchService, {} as never),
    Layer.succeed(AgentMemory, agentMemory as never),
    Layer.succeed(MemoryRepositoryAccess, {
      repositoryIdByFullName: () => Effect.succeedNone,
      accessibleRepositoryIds: () =>
        Effect.succeed({ verified: new Set<string>(), degraded: false }),
    }),
    Layer.succeed(GithubCoding, {} as never),
    Layer.succeed(SearchSyncScheduler, {} as never),
    Layer.succeed(ServerZero, {} as never),
    Layer.succeed(ConnectorResources, {} as never),
    Layer.succeed(CircleAgentCheckBackScheduling, {} as never),
    Layer.succeed(PageRender, {} as never),
    Layer.succeed(VideoMedia, {} as never),
    Layer.succeed(ConnectedToolExecuteCatalog, {} as never),
    Layer.succeed(RedisClientService, {} as never),
    Layer.succeed(StoryCollabClient, {} as never),
  );

const withoutDatabase = (agentMemory: unknown) =>
  Layer.merge(toolServices(agentMemory), Layer.succeed(PrismaService, {} as never));

const withSearch = (search: ReintersectSearch["search"]) =>
  Layer.merge(
    withoutDatabase({}),
    Layer.succeed(ReintersectSearch, ReintersectSearch.make({ search })),
  );

const withSeededDatabase = Layer.merge(toolServices({}), createAllDbsLayer({ seed: true }));

const memoryPermissions = Effect.fn("test.memoryPermissions")(function* (
  scopes: ReadonlyArray<MemoryScope>,
  connectedCircle = false,
) {
  return {
    allowedScopes: yield* Ref.make(scopes),
    privateConversation: false,
    participantMemberIds: [BRUNO_MEMBER_ID],
    assistantMessageId: yield* Ref.make("agent-reply"),
    attributionMemberId: yield* Ref.make<string | undefined>(undefined),
    record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
    sensitiveValues: [],
    codingEnabled: false,
    connectedCircle,
    repositories: [],
  };
});

const outcomeToolsFor = (mode: CircleAgentTrigger, decisions: boolean) =>
  Object.fromEntries(
    Array.map(
      Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
        ["Reply"],
        mode === "checkBack" ? [] : ["StartRun"],
        decisions && mode !== "checkBack" ? ["StartDecision"] : [],
        mode === "explicit" ? [] : ["StayQuiet"],
      ]),
      (name) => [name, stubTool()] as const,
    ),
  );

interface BuildToolsOptions {
  readonly mode: CircleAgentTrigger;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly connections: Option.Option<Record<string, Tool>>;
  readonly audience?: CircleAudience;
  readonly scopes?: ReadonlyArray<MemoryScope>;
  readonly connectedCircle?: boolean;
  readonly external?: boolean;
  readonly inputModalities?: ReadonlyArray<string>;
  readonly integrationTools?: Record<string, Tool>;
  readonly onSlowCall?: SlowCallHandoff;
}

const buildTools = Effect.fn("test.buildTools")(function* ({
  mode,
  capabilities,
  connections,
  audience = ALL_HANDS_AUDIENCE,
  scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE],
  connectedCircle = false,
  external = false,
  inputModalities = ["text"],
  integrationTools,
  onSlowCall = NO_SLOW_CALL_HANDOFF,
}: BuildToolsOptions) {
  return yield* buildCircleAgentTools({
    turnId: "turn-1",
    place: CircleAgentToolPlace.Circle({
      audience,
      mode,
      agentReply: AGENT_REPLY,
      notepad: { ...notepadTurn(mode), connected: connectedCircle, external },
      connectionActor: { ...BRUNO_ACTOR, personalConnections: !connectedCircle },
    }),
    capabilities,
    memoryPermissions: yield* memoryPermissions(scopes, connectedCircle),
    currentUser: BRUNO,
    connections,
    ...(integrationTools === undefined ? {} : { integrationTools }),
    outcomeTools: outcomeToolsFor(mode, capabilities.decisions),
    callTools: CALL_TOOLS,
    timeZone: null,
    inputModalities,
    onLimitReached: Effect.void,
    onSlowCall,
  });
});

const sortedNames = (tools: object) => Array.sort(Object.keys(tools), Order.string);

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

interface Combination {
  readonly mode: CircleAgentTrigger;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly withConnections: boolean;
}

const COMBINATIONS = Array.flatMap(["explicit", "implicit", "checkBack"] as const, (mode) =>
  Array.flatMap([false, true], (memory) =>
    Array.flatMap([false, true], (memoryExtras) =>
      Array.flatMap([false, true], (decisions) =>
        Array.flatMap([false, true], (pin) =>
          Array.map(
            [false, true],
            (withConnections): Combination => ({
              mode,
              capabilities: { memory, memoryExtras, decisions, pin },
              withConnections,
            }),
          ),
        ),
      ),
    ),
  ),
);

const expectedNames = ({ mode, capabilities, withConnections }: Combination) => {
  const checkBack = mode === "checkBack";

  return Array.sort(
    Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
      READ_TOOLS,
      capabilities.memory ? MEMORY_READ_TOOLS : [],
      capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOLS : [],
      capabilities.memory && !checkBack ? MEMORY_WRITE_TOOLS : [],
      withConnections && !checkBack ? CONNECTION_TOOLS : [],
      capabilities.pin && !checkBack ? ["PinToCircle"] : [],
      checkBack ? [] : ["ScheduleCheckBack", "ScheduleCall"],
      checkBack ? NOTE_TOOLS : PERSON_NOTEPAD_TOOLS,
      mode === "explicit" ? ["ReadMyDirectMessages"] : [],
      Object.keys(outcomeToolsFor(mode, capabilities.decisions)),
    ]),
    Order.string,
  );
};

const buildCombination = ({ mode, capabilities, withConnections }: Combination) =>
  buildTools({
    mode,
    capabilities,
    connections: withConnections ? CONNECTIONS : Option.none(),
  });

describe("buildCircleAgentTools tool names", () => {
  it.effect("reads the guide with all capabilities and connections off", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      });
      const result = yield* callTool(tools.ReadCapabilityGuide, {});

      expect(result).toBe(CAPABILITY_GUIDE);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers memory reads but no memory writes in a connected circle", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: ALL_CAPABILITIES,
        connections: Option.none(),
        scopes: [CIRCLE_SCOPE],
        connectedCircle: true,
      });
      const names = sortedNames(tools);

      expect(names).toEqual(expect.arrayContaining([...MEMORY_READ_TOOLS, ...MEMORY_EXTRAS_TOOLS]));
      expect(Array.intersection(names, MEMORY_WRITE_TOOLS)).toStrictEqual([]);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers the story tools only outside connected and external circles", () =>
    Effect.gen(function* () {
      const storyTools = (tools: object) =>
        Array.intersection(sortedNames(tools), ["GetStories", "ReadStory"]);
      const build = (place: Pick<BuildToolsOptions, "connectedCircle" | "external">) =>
        buildTools({
          mode: "explicit",
          capabilities: ALL_CAPABILITIES,
          connections: Option.none(),
          ...place,
        });

      const internal = yield* build({});
      const connected = yield* build({ connectedCircle: true });
      const external = yield* build({ external: true });

      expect(storyTools(internal)).toStrictEqual(["GetStories", "ReadStory"]);
      expect(storyTools(connected)).toStrictEqual([]);
      expect(storyTools(external)).toStrictEqual([]);
      expect(sortedNames(connected)).toContain("ReadConversation");
      expect(sortedNames(external)).toContain("ReadConversation");
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers only reads and the two main outcomes with every capability off", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      });
      const names = sortedNames(tools);

      expect(names).not.toContain("GetConversation");
      expect(names.filter((name) => name === "ReadConversation")).toHaveLength(1);
      expect(names).toStrictEqual([
        "CancelRoutine",
        "CancelWatch",
        "CreateRoutine",
        "CreateWatch",
        "FindInAsset",
        "FindInLink",
        "GetCall",
        "GetCalls",
        "GetCircles",
        "GetConversations",
        "GetStories",
        "ListCircleBookmarks",
        "ListEmojis",
        "LookupEmoji",
        "NoteDone",
        "NoteUpdate",
        "NoteWrite",
        "ReadAppLog",
        "ReadCallChat",
        "ReadCallTranscript",
        "ReadCapabilityGuide",
        "ReadCircleChat",
        "ReadConversation",
        "ReadMyDirectMessages",
        "ReadStory",
        "RenderAssetPage",
        "Reply",
        "ScheduleCall",
        "ScheduleCheckBack",
        "SearchReintersect",
        "StartRun",
        "ViewAsset",
        "ViewLink",
        "WaitForVideo",
      ]);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers the whole closed list on a follow-up with every capability on", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "implicit",
        capabilities: ALL_CAPABILITIES,
        connections: CONNECTIONS,
      });

      expect(sortedNames(tools)).toStrictEqual([
        "CancelRoutine",
        "CancelWatch",
        "CreateRoutine",
        "CreateWatch",
        "ExecuteConnectorTools",
        "ExploreRelations",
        "FindInAsset",
        "FindInLink",
        "FindPeople",
        "Forget",
        "GetCall",
        "GetCalls",
        "GetCircles",
        "GetConnectorToolSchemas",
        "GetConversations",
        "GetStories",
        "ListCircleBookmarks",
        "ListEmojis",
        "LookupEmoji",
        "NoteDone",
        "NoteUpdate",
        "NoteWrite",
        "PinToCircle",
        "ReadAppLog",
        "ReadCallChat",
        "ReadCallTranscript",
        "ReadCapabilityGuide",
        "ReadCircleChat",
        "ReadConversation",
        "ReadStory",
        "Remember",
        "RenderAssetPage",
        "Reply",
        "ScheduleCall",
        "ScheduleCheckBack",
        "SearchConnectorTools",
        "SearchMemories",
        "SearchReintersect",
        "StartDecision",
        "StartRun",
        "StayQuiet",
        "ViewAsset",
        "ViewLink",
        "WaitForVideo",
      ]);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers exactly the expected tools for every mode and capability combination", () =>
    Effect.gen(function* () {
      expect(COMBINATIONS).toHaveLength(96);

      yield* Effect.forEach(COMBINATIONS, (combination) =>
        Effect.map(buildCombination(combination), (tools) =>
          expect({ combination, names: sortedNames(tools) }).toStrictEqual({
            combination,
            names: expectedNames(combination),
          }),
        ),
      );
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers the same tools and descriptions when no integration tools are usable", () =>
    Effect.forEach(COMBINATIONS, (combination) =>
      Effect.gen(function* () {
        const connections = combination.withConnections ? CONNECTIONS : Option.none();
        const without = yield* buildCombination(combination);
        const empty = yield* buildTools({ ...combination, connections, integrationTools: {} });
        const descriptions = (tools: Record<string, Tool>) =>
          Array.sort(
            Object.entries(tools).map(([name, offered]) => `${name}: ${offered.description ?? ""}`),
            Order.string,
          );

        expect({ combination, tools: descriptions(empty) }).toStrictEqual({
          combination,
          tools: descriptions(without),
        });
      }),
    ).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers integration insert tools except when checking back", () =>
    Effect.gen(function* () {
      const integrationTools = { integration_insert_polls_poll: stubTool() };
      const explicit = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
        integrationTools,
      });
      const checkBack = yield* buildTools({
        mode: "checkBack",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
        integrationTools,
      });

      expect(sortedNames(explicit)).toContain("integration_insert_polls_poll");
      expect(sortedNames(checkBack)).not.toContain("integration_insert_polls_poll");
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("never offers an excluded tool in any combination", () =>
    Effect.forEach(COMBINATIONS, (combination) =>
      Effect.map(buildCombination(combination), (tools) =>
        expect({
          combination,
          excluded: Array.intersection(Object.keys(tools), NEVER_INCLUDED),
        }).toStrictEqual({ combination, excluded: [] }),
      ),
    ).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("drops any connection tool that is not on the closed list", () =>
    Effect.gen(function* () {
      const tools = yield* buildCircleAgentTools({
        turnId: "turn-1",
        place: CircleAgentToolPlace.Circle({
          audience: ALL_HANDS_AUDIENCE,
          mode: "explicit",
          agentReply: AGENT_REPLY,
          notepad: notepadTurn("explicit"),
          connectionActor: BRUNO_ACTOR,
        }),
        capabilities: NO_CAPABILITIES,
        memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE]),
        currentUser: BRUNO,
        connections: Option.some({
          SearchConnectorTools: stubTool(),
          ExecuteConnectorTools: stubTool(),
          GetConnectorToolSchemas: stubTool(),
          InjectedConnectionTool: stubTool(),
        }),
        outcomeTools: outcomeToolsFor("explicit", false),
        callTools: { ...CALL_TOOLS, CancelCall: stubTool() },
        timeZone: null,
        inputModalities: [],
        onLimitReached: Effect.void,
        onSlowCall: NO_SLOW_CALL_HANDOFF,
      });

      expect(sortedNames(tools)).toStrictEqual(
        Array.sort(
          [
            ...READ_TOOLS,
            ...CONNECTION_TOOLS,
            ...PERSON_NOTEPAD_TOOLS,
            "ReadMyDirectMessages",
            "Reply",
            "ScheduleCall",
            "ScheduleCheckBack",
            "StartRun",
          ],
          Order.string,
        ),
      );
    }).pipe(Effect.provide(withoutDatabase({}))),
  );
});

describe("buildCircleAgentTools execution context", () => {
  it.effect(
    "applies the circle audience when a read tool executes",
    () =>
      Effect.gen(function* () {
        const inAllHands = yield* buildTools({
          mode: "explicit",
          capabilities: NO_CAPABILITIES,
          connections: Option.none(),
        });
        const inFrens = yield* buildTools({
          mode: "explicit",
          capabilities: NO_CAPABILITIES,
          connections: Option.none(),
          audience: circleAudience(FRENS_TEAM_ID, testPostId(0)),
        });

        const opened = yield* callTool(inAllHands.ReadConversation, {
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
          position: { kind: "start" },
          limit: 1,
        });
        const refused = yield* Effect.flip(
          callTool(inAllHands.ReadConversation, {
            conversationId: testPostId(0),
            position: { kind: "start" },
            limit: 1,
          }),
        );
        const openedInFrens = yield* callTool(inFrens.ReadConversation, {
          conversationId: testPostId(0),
          position: { kind: "start" },
          limit: 1,
        });
        const circles = yield* callTool(inAllHands.GetCircles, {});

        expect(opened).toMatchObject({ id: ALL_HANDS_DISCUSSION_POST_ID });
        expect(refused).toContain("ConversationNotFoundError");
        expect(openedInFrens).toMatchObject({ id: testPostId(0) });
        expect(circles).toMatchObject({ circles: [{ id: ALL_HANDS_TEAM_ID }] });
      }).pipe(Effect.provide(withSeededDatabase)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps an admins-only part of an app block out of a conversation read for the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const blockId = yield* seedIntegrationBlock({ postId, teamId: ALL_HANDS_TEAM_ID });
        const { appId } = yield* db.integrationBlock.update({
          where: { id: blockId },
          data: {
            tree: {
              type: "uiBlock",
              attrs: { catalog: 1, summary: "Deploy" },
              content: [{ type: "uiAudienceSlot", attrs: { slot: "admins" } }],
            },
          },
          select: { appId: true },
        });

        yield* db.integrationBlockAudienceSlot.create({
          data: {
            blockId,
            slot: "admins",
            kind: "Admins",
            tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Rollback" }, content: [] },
            treeText: "Rollback key is in the admin vault",
            revision: 0,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: {
            content: documentNode([
              makeIntegrationBlockNode({
                blockId,
                appId,
                blockType: "deploy",
                title: "Deploy",
                summary: "Deploy",
              }),
            ]),
          },
        });

        const tools = yield* buildTools({
          mode: "explicit",
          capabilities: NO_CAPABILITIES,
          connections: Option.none(),
        });
        const read = yield* callTool(tools.ReadConversation, {
          conversationId: postId,
          position: { kind: "start" },
          limit: 1,
        });

        expect(JSON.stringify(read)).toContain("Content from Deploy board");
        expect(JSON.stringify(read)).not.toContain("admin vault");
      }).pipe(Effect.provide(withSeededDatabase)),
    TEST_TIMEOUT,
  );

  it.effect("applies the memory permissions and audience when a memory search executes", () => {
    const retrieve = vi.fn((_request: { readonly scopes: ReadonlyArray<MemoryScope> }) =>
      Effect.succeed([
        memoryFact("memory-member", MEMBER_SCOPE),
        memoryFact("memory-circle", CIRCLE_SCOPE),
      ]),
    );
    const forMemories = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: ALL_CAPABILITIES,
        connections: Option.none(),
        scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE, MEMBER_SCOPE],
      });

      const result = yield* callTool(tools.SearchMemories, { query: "how do deploys work" });

      expect(retrieve).toHaveBeenCalledTimes(1);
      expect(retrieve.mock.calls[0]?.[0].scopes).toContainEqual(CIRCLE_SCOPE);
      expect(retrieve.mock.calls[0]?.[0].scopes).not.toContainEqual(MEMBER_SCOPE);
      expect(result).toMatchObject({ facts: [{ memoryId: "memory-circle" }] });
      expect(JSON.stringify(result)).not.toContain("memory-member");
    }).pipe(Effect.provide(withoutDatabase({ retrieve, relations: { forMemories } })));
  });
});

describe("buildCircleAgentTools emoji and assets", () => {
  it.effect(
    "lists emoji in the circle's own scope without a conversation",
    () =>
      Effect.gen(function* () {
        const tools = yield* buildTools({
          mode: "explicit",
          capabilities: NO_CAPABILITIES,
          connections: Option.none(),
        });

        const result = yield* callTool(tools.ListEmojis, {});

        expect(result).toMatchObject({ unknown: [], truncated: false });
      }).pipe(Effect.provide(withSeededDatabase)),
    TEST_TIMEOUT,
  );

  it.effect("delivers viewed assets and looked up emoji to the model natively", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      });

      expect(typeof tools.ViewAsset?.toModelOutput).toBe("function");
      expect(typeof tools.WaitForVideo?.toModelOutput).toBe("function");
      expect(typeof tools.RenderAssetPage?.toModelOutput).toBe("function");
      expect(typeof tools.LookupEmoji?.toModelOutput).toBe("function");
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect.each(["circle", "direct"] as const)(
    "delivers rendered attachment pages to the model as native images in a %s conversation",
    (place) => {
      const asset = {
        id: "asset-report",
        fileName: "report.pdf",
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "Post",
        locationId: ALL_HANDS_DISCUSSION_POST_ID,
      };
      const bytes = new Uint8Array([1, 2, 3]);
      const ensurePageRender = vi.fn(() =>
        Effect.succeed({ bytes, mediaType: "image/jpeg" as const, width: 1536, height: 2048 }),
      );
      const output = { fileName: asset.fileName, page: 2, pageCount: 12, delivery: "native" };

      return Effect.gen(function* () {
        const tools = yield* place === "circle"
          ? buildTools({
              mode: "explicit",
              capabilities: NO_CAPABILITIES,
              connections: Option.none(),
              inputModalities: ["text", "image"],
            })
          : buildDirectTools({
              capabilities: NO_CAPABILITIES,
              inputModalities: ["text", "image"],
            });
        const result = yield* Effect.promise(async () =>
          tools.RenderAssetPage?.toModelOutput?.({
            toolCallId: "render-page",
            input: { assetId: asset.id, page: 2 },
            output,
          }),
        );

        expect(result).toStrictEqual({
          type: "content",
          value: [
            { type: "text", text: JSON.stringify(output) },
            {
              type: "file",
              mediaType: "image/jpeg",
              filename: "report.pdf page 2.jpg",
              data: { type: "data", data: bytes },
            },
          ],
        });
        expect(ensurePageRender).toHaveBeenCalledExactlyOnceWith({
          fileUploadId: asset.id,
          page: 1,
        });
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            toolServices({}),
            Layer.succeed(PrismaService, {
              fileUpload: { findUnique: () => Effect.succeed(asset) },
              teamMessageBoardPost: {
                findFirst: () => Effect.succeed({ teamId: ALL_HANDS_TEAM_ID }),
              },
            } as never),
            Layer.succeed(PageRender, PageRender.make({ ensurePageRender })),
          ),
        ),
      );
    },
  );
});

describe("buildCircleAgentTools tool timeout", () => {
  it.effect("fails a read that never answers with a readable timeout after the tool bound", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      }).pipe(
        Effect.provide(
          withSearch(() =>
            Deferred.succeed(invoked, undefined).pipe(Effect.zipRight(Effect.never)),
          ),
        ),
      );

      const fiber = yield* Effect.fork(
        Effect.flip(callTool(tools.SearchReintersect, { query: "launch plan" })),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.subtract(TOOL_TIMEOUT, Duration.seconds(1)));
      yield* Effect.yieldNow();

      expect(Option.isNone(yield* Fiber.poll(fiber))).toBe(true);

      yield* TestClock.adjust(Duration.seconds(2));

      const failure = yield* Fiber.join(fiber);

      expect(failure).toContain("ToolExecutionFailedError");
      expect(failure).toContain("within 20 seconds");
    }),
  );

  it.effect("returns a fast read unchanged", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      }).pipe(Effect.provide(withSearch(() => Effect.succeed({ hasMore: false, results: [] }))));

      const result = yield* callTool(tools.SearchReintersect, { query: "launch plan" });

      expect(result).toStrictEqual({ hasMore: false, results: [] });
    }),
  );

  it.effect("keeps the 20 second cap on the connection search tool when slow calls hand off", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const onSlowCall = vi.fn(() => Effect.succeed(true));
      const search = tool({
        inputSchema: jsonSchema({ type: "object" }),
        execute: () => {
          Deferred.unsafeDone(invoked, Exit.void);

          return new Promise<unknown>(() => undefined);
        },
      });
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.some({
          SearchConnectorTools: search,
          ExecuteConnectorTools: stubTool(),
        }),
        onSlowCall,
      });

      const fiber = yield* Effect.fork(Effect.flip(callTool(tools.SearchConnectorTools, {})));

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.sum(TOOL_TIMEOUT, Duration.seconds(1)));

      expect(yield* Fiber.join(fiber)).toContain("within 20 seconds");
      expect(onSlowCall).not.toHaveBeenCalled();
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("leaves the outcome tools unwrapped", () =>
    Effect.gen(function* () {
      const outcomeTools = outcomeToolsFor("implicit", true);

      const tools = yield* buildCircleAgentTools({
        turnId: "turn-1",
        place: CircleAgentToolPlace.Circle({
          audience: ALL_HANDS_AUDIENCE,
          mode: "implicit",
          agentReply: AGENT_REPLY,
          notepad: notepadTurn("implicit"),
          connectionActor: BRUNO_ACTOR,
        }),
        capabilities: ALL_CAPABILITIES,
        memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE]),
        currentUser: BRUNO,
        connections: Option.none(),
        outcomeTools,
        callTools: CALL_TOOLS,
        timeZone: null,
        inputModalities: [],
        onLimitReached: Effect.void,
        onSlowCall: NO_SLOW_CALL_HANDOFF,
      });

      expect(tools.ScheduleCall).toBe(CALL_TOOLS.ScheduleCall);
      expect(tools.Reply).toBe(outcomeTools.Reply);
      expect(tools.StartRun).toBe(outcomeTools.StartRun);
      expect(tools.StartDecision).toBe(outcomeTools.StartDecision);
      expect(tools.StayQuiet).toBe(outcomeTools.StayQuiet);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );
});

const BRUNO_AND_FABIA = Audience.Pair({
  memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
  allowedCircleIds: [ALL_HANDS_TEAM_ID],
  sourceMessageId: "dm-source-message",
});

const PAIR_SCOPE: MemoryScope = {
  kind: "pair",
  organizationId: REINTERSECT_ORG_ID,
  memberAId: BRUNO_MEMBER_ID,
  memberBId: FABIA_MEMBER_ID,
};

const NO_DIRECT_OFFERS: DirectAgentToolOffers = {
  memoryWrites: false,
  connections: false,
  scheduleCall: false,
};

const DIRECT_OUTCOME_TOOLS = { Reply: stubTool(), StayQuiet: stubTool() };

interface BuildDirectToolsOptions {
  readonly capabilities: CircleAgentToolCapabilities;
  readonly offers?: DirectAgentToolOffers;
  readonly connections?: Option.Option<Record<string, Tool>>;
  readonly tools?: Record<string, Tool>;
  readonly inputModalities?: ReadonlyArray<string>;
}

const buildDirectTools = Effect.fn("test.buildDirectTools")(function* ({
  capabilities,
  offers = NO_DIRECT_OFFERS,
  connections = Option.none(),
  tools = {},
  inputModalities = ["text"],
}: BuildDirectToolsOptions) {
  return yield* buildCircleAgentTools({
    turnId: "dm-turn-1",
    place: CircleAgentToolPlace.Direct({
      audience: BRUNO_AND_FABIA,
      offers,
      tools,
      store: CIRCLE_AGENT_ACTION_STORE,
    }),
    capabilities,
    memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE, PAIR_SCOPE]),
    currentUser: BRUNO,
    connections,
    outcomeTools: DIRECT_OUTCOME_TOOLS,
    callTools: CALL_TOOLS,
    timeZone: null,
    inputModalities,
    onLimitReached: Effect.void,
    onSlowCall: NO_SLOW_CALL_HANDOFF,
  });
});

const shownInput = (target: Tool | undefined) =>
  Effect.promise(async () =>
    JSON.stringify(target === undefined ? null : await asSchema(target.inputSchema).jsonSchema),
  );

describe("buildCircleAgentTools in a direct conversation", () => {
  it.effect("names direct messages and the pair's memory to a direct conversation only", () =>
    Effect.gen(function* () {
      const direct = yield* buildDirectTools({
        capabilities: ALL_CAPABILITIES,
        offers: { memoryWrites: true, connections: false, scheduleCall: false },
      });
      const circle = yield* buildTools({
        mode: "explicit",
        capabilities: ALL_CAPABILITIES,
        connections: Option.none(),
        external: true,
      });

      expect(yield* shownInput(direct.SearchReintersect)).toContain("directMessage");
      expect(yield* shownInput(direct.SearchMemories)).toContain('"pair"');
      expect(yield* shownInput(direct.Remember)).toContain('"pair"');
      expect(yield* shownInput(circle.SearchReintersect)).not.toContain("directMessage");
      expect(yield* shownInput(circle.SearchMemories)).not.toContain('"pair"');
      expect(yield* shownInput(circle.Remember)).not.toContain('"pair"');
      expect(yield* shownInput(circle.Remember)).toContain('"workspace"');
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers every read, the memory reads and the outcomes with every action off", () =>
    Effect.gen(function* () {
      const tools = yield* buildDirectTools({
        capabilities: ALL_CAPABILITIES,
        connections: CONNECTIONS,
      });

      expect(sortedNames(tools)).toStrictEqual(
        Array.sort(
          [...READ_TOOLS, ...MEMORY_READ_TOOLS, ...MEMORY_EXTRAS_TOOLS, "Reply", "StayQuiet"],
          Order.string,
        ),
      );
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers the reads alone when memory is off", () =>
    Effect.gen(function* () {
      const tools = yield* buildDirectTools({ capabilities: NO_CAPABILITIES });

      expect(sortedNames(tools)).toStrictEqual(
        Array.sort([...READ_TOOLS, "Reply", "StayQuiet"], Order.string),
      );
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("adds exactly the tools of each action that is switched on", () =>
    Effect.gen(function* () {
      const namesWith = (offers: DirectAgentToolOffers) =>
        Effect.map(
          buildDirectTools({ capabilities: ALL_CAPABILITIES, offers, connections: CONNECTIONS }),
          (tools) => Array.difference(Object.keys(tools), [...READ_TOOLS, "Reply", "StayQuiet"]),
        );
      const reads = [...MEMORY_READ_TOOLS, ...MEMORY_EXTRAS_TOOLS];

      expect(Array.sort(yield* namesWith(NO_DIRECT_OFFERS), Order.string)).toStrictEqual(
        Array.sort(reads, Order.string),
      );
      expect(
        Array.sort(yield* namesWith({ ...NO_DIRECT_OFFERS, memoryWrites: true }), Order.string),
      ).toStrictEqual(Array.sort([...reads, ...MEMORY_WRITE_TOOLS], Order.string));
      expect(
        Array.sort(yield* namesWith({ ...NO_DIRECT_OFFERS, connections: true }), Order.string),
      ).toStrictEqual(Array.sort([...reads, ...CONNECTION_TOOLS], Order.string));
      expect(
        Array.sort(yield* namesWith({ ...NO_DIRECT_OFFERS, scheduleCall: true }), Order.string),
      ).toStrictEqual(Array.sort([...reads, "ScheduleCall"], Order.string));
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers the direct conversation's own tools as given, without wrapping them", () =>
    Effect.gen(function* () {
      const reminder = stubTool();
      const tools = yield* buildDirectTools({
        capabilities: NO_CAPABILITIES,
        tools: { SetReminder: reminder },
      });

      expect(tools.SetReminder).toBe(reminder);
      expect(sortedNames(tools)).toStrictEqual(
        Array.sort([...READ_TOOLS, "Reply", "SetReminder", "StayQuiet"], Order.string),
      );
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("never offers a pin, a check back or an excluded tool, whatever is switched on", () =>
    Effect.gen(function* () {
      const tools = yield* buildDirectTools({
        capabilities: ALL_CAPABILITIES,
        offers: { memoryWrites: true, connections: true, scheduleCall: true },
        connections: CONNECTIONS,
      });

      expect(
        Array.intersection(Object.keys(tools), [
          "PinToCircle",
          "ScheduleCheckBack",
          ...NEVER_INCLUDED,
        ]),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect(
    "applies the pair audience when a read tool executes",
    () =>
      Effect.gen(function* () {
        const tools = yield* buildDirectTools({ capabilities: NO_CAPABILITIES });

        const opened = yield* callTool(tools.ReadConversation, {
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
          position: { kind: "start" },
          limit: 1,
        });
        const refused = yield* Effect.flip(
          callTool(tools.ReadConversation, {
            conversationId: testPostId(0),
            position: { kind: "start" },
            limit: 1,
          }),
        );
        const circles = yield* callTool(tools.GetCircles, {});
        const bookmarks = yield* Effect.flip(
          callTool(tools.ListCircleBookmarks, { circleId: BRUNO_TEAM_ID }),
        );

        expect(opened).toMatchObject({ id: ALL_HANDS_DISCUSSION_POST_ID });
        expect(refused).toContain("ConversationNotFoundError");
        expect(circles).toMatchObject({ circles: [{ id: ALL_HANDS_TEAM_ID }] });
        expect(bookmarks).toContain("ToolExecutionFailedError");
      }).pipe(Effect.provide(withSeededDatabase)),
    TEST_TIMEOUT,
  );

  it.effect("lists emoji from the workspace and the shared circles only", () => {
    const findMany = vi.fn((_query: { readonly where: { readonly AND: ReadonlyArray<unknown> } }) =>
      Effect.succeed([]),
    );

    return Effect.gen(function* () {
      const tools = yield* buildDirectTools({ capabilities: NO_CAPABILITIES });

      yield* callTool(tools.ListEmojis, {});

      expect(findMany.mock.calls[0]?.[0].where.AND[0]).toStrictEqual({
        OR: [{ teamId: null }, { teamId: { in: [ALL_HANDS_TEAM_ID] } }],
      });
    }).pipe(
      Effect.provide(
        Layer.merge(
          toolServices({}),
          Layer.succeed(PrismaService, { customEmoji: { findMany } } as never),
        ),
      ),
    );
  });

  it.effect("searches the pair, workspace and shared circle memory, and no other scope", () => {
    const retrieve = vi.fn((_request: { readonly scopes: ReadonlyArray<MemoryScope> }) =>
      Effect.succeed([
        memoryFact("memory-member", MEMBER_SCOPE),
        memoryFact("memory-circle", CIRCLE_SCOPE),
        memoryFact("memory-other-circle", { ...CIRCLE_SCOPE, teamId: FRENS_TEAM_ID }),
        memoryFact("memory-pair", PAIR_SCOPE),
        memoryFact("memory-other-pair", { ...PAIR_SCOPE, memberBId: "someone-else" }),
      ]),
    );
    const forMemories = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const tools = yield* buildDirectTools({ capabilities: ALL_CAPABILITIES });

      const result = yield* callTool(tools.SearchMemories, { query: "what did we agree" });
      const personal = yield* Effect.flip(
        callTool(tools.SearchMemories, { query: "what did we agree", scope: "personal" }),
      );
      const outside = yield* Effect.flip(
        callTool(tools.SearchMemories, {
          query: "what did we agree",
          scope: "circle",
          circleId: FRENS_TEAM_ID,
        }),
      );

      expect(retrieve).toHaveBeenCalledTimes(1);
      expect(retrieve.mock.calls[0]?.[0].scopes).toStrictEqual([
        WORKSPACE_SCOPE,
        CIRCLE_SCOPE,
        PAIR_SCOPE,
      ]);
      expect(forMemories).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: [WORKSPACE_SCOPE, CIRCLE_SCOPE, PAIR_SCOPE] }),
      );
      expect(result).toMatchObject({
        facts: [{ memoryId: "memory-circle" }, { memoryId: "memory-pair" }],
      });
      expect(JSON.stringify(result)).not.toContain("memory-member");
      expect(JSON.stringify(result)).not.toContain("memory-other");
      expect(personal).toContain("never anyone's personal memory");
      expect(outside).toContain("Not both people");
    }).pipe(Effect.provide(withoutDatabase({ retrieve, relations: { forMemories } })));
  });
});

describe("buildCircleAgentTools for unprompted turns", () => {
  const UNPROMPTED_NEVER = [
    "StartRun",
    "StartChat",
    "StartDecision",
    "React",
    "ScheduleCall",
    "ScheduleCheckBack",
    "PinToCircle",
    "Remember",
    "Forget",
    "CreateRoutine",
    "CancelRoutine",
    "CreateWatch",
    "CancelWatch",
    "ReadDirectMessages",
    "ReadMyDirectMessages",
    "integration_insert_polls_poll",
  ];

  it.effect("offers no runs, chats, decisions, calls, DMs or writes beyond notes", () =>
    Effect.forEach(["proactive", "overlap", "routine", "watch"] as const, (mode) =>
      Effect.gen(function* () {
        const outcome = yield* makeOutcomeTools({
          mode,
          decisions: true,
          handoff: "ready",
          memberSubscription: true,
          emoji: { cap: 0, usable: [] },
          limitReached: Effect.succeed(false),
          request: "",
          requestAsks: false,
          requestNamesAgents: [],
        });
        const tools = yield* buildCircleAgentTools({
          turnId: "turn-1",
          place: CircleAgentToolPlace.Circle({
            audience: ALL_HANDS_AUDIENCE,
            mode,
            agentReply: AGENT_REPLY,
            notepad: { ...notepadTurn(mode), asker: Option.none() },
            connectionActor: { memberId: "reintersect", orgId: REINTERSECT_ORG_ID, readOnly: true },
          }),
          capabilities: ALL_CAPABILITIES,
          memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE]),
          currentUser: {
            memberId: "reintersect",
            userId: "reintersect",
            orgId: REINTERSECT_ORG_ID,
          },
          connections: CONNECTIONS,
          integrationTools: { integration_insert_polls_poll: stubTool() },
          outcomeTools: outcome.tools,
          callTools: CALL_TOOLS,
          timeZone: null,
          inputModalities: ["text"],
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
        });
        const names = sortedNames(tools);

        expect({ mode, never: Array.intersection(names, UNPROMPTED_NEVER) }).toStrictEqual({
          mode,
          never: [],
        });
        expect(names).toEqual(expect.arrayContaining([...NOTE_TOOLS, ...CONNECTION_TOOLS]));
        expect(names).toContain("StayQuiet");
      }),
    ).pipe(Effect.provide(withoutDatabase({}))),
  );
});

describe("buildCircleAgentTools direct message reach", () => {
  const ALL_MODES = [
    "explicit",
    "implicit",
    "checkBack",
    "proactive",
    "overlap",
    "routine",
    "watch",
  ] as const;

  it.effect("offers ReadMyDirectMessages on explicit mentions only", () =>
    Effect.forEach(ALL_MODES, (mode) =>
      Effect.map(
        buildTools({ mode, capabilities: NO_CAPABILITIES, connections: Option.none() }),
        (tools) =>
          expect({
            mode,
            offered: Object.keys(tools).includes("ReadMyDirectMessages"),
          }).toStrictEqual({ mode, offered: mode === "explicit" }),
      ),
    ).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("lets SearchReintersect include the asker's direct messages only with DM reach", () =>
    Effect.forEach(ALL_MODES, (mode) =>
      Effect.gen(function* () {
        const tools = yield* buildTools({
          mode,
          capabilities: NO_CAPABILITIES,
          connections: Option.none(),
        });
        const shown = yield* shownInput(tools.SearchReintersect);

        expect({ mode, includes: shown.includes("includeDirectMessages") }).toStrictEqual({
          mode,
          includes: mode === "explicit",
        });
      }),
    ).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect.each([
    { circle: "an external", external: true, connectedCircle: false },
    { circle: "a connected", external: false, connectedCircle: true },
  ])("reads no direct messages in $circle circle", ({ external, connectedCircle }) =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
        external,
        connectedCircle,
        scopes: [CIRCLE_SCOPE],
      });

      expect(Object.keys(tools)).not.toContain("ReadMyDirectMessages");
      expect(yield* shownInput(tools.SearchReintersect)).not.toContain("includeDirectMessages");
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("keeps the pair audience output on ReadMyDirectMessages instead of the circle's", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
        inputModalities: ["text", "image"],
      });
      const output = yield* Effect.promise(async () =>
        tools.ReadMyDirectMessages?.toModelOutput?.({
          toolCallId: "read-direct-messages",
          input: {},
          output: { note: "", conversations: [] },
        }),
      );

      expect(output).toStrictEqual({ type: "text", value: "Read with the pair audience" });
    }).pipe(Effect.provide(withoutDatabase({}))),
  );
});
