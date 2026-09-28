import type { MemoryScope, RetrievedMemory } from "@reintersect/agent-memory";
import type { CircleAgentTriggerMode } from "@reintersect/effect/schema";
import type { Tool } from "ai";
import type { CircleAgentToolCapabilities, CircleAudience } from "./toolkitTypes";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  AnalyticsService,
  MeilisearchService,
  S3Service,
  WebReferences,
} from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { jsonSchema, tool } from "ai";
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
import { CodingToolkit } from "#ai/tools/coding/tools";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TOOL_TIMEOUT } from "./ledgerTools";
import { makeOutcomeTools } from "./outcomeTools";
import { buildCircleAgentTools } from "./toolkit";

const TEST_TIMEOUT = { timeout: 30_000 };

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const READ_TOOLS = [
  "SearchReintersect",
  "GetCircles",
  "ListCircleBookmarks",
  "GetConversations",
  "GetConversation",
  "ViewLink",
  "FindInLink",
  "ViewAsset",
  "FindInAsset",
];

const MEMORY_READ_TOOLS = ["SearchMemories", "ExploreRelations"];

const MEMORY_EXTRAS_TOOLS = ["FindPeople"];

const MEMORY_WRITE_TOOLS = ["Remember", "Forget"];

const CONNECTION_TOOLS = ["SearchConnectorTools", "ExecuteConnectorTools"];

const NEVER_INCLUDED = [
  "GetRecentActivity",
  "SearchConversations",
  "ReadConversation",
  "PromoteMemory",
  "RenderAssetPage",
  "CheckConnections",
  "GetConnectorToolSchemas",
  "TaskComplete",
  "TaskFailed",
  "ReportProgress",
  "SetTodos",
  "AddTodo",
  "MarkTodoDone",
  "UpdateTodoStatus",
  "GetComponentDetails",
  "LookupEmoji",
  "ListEmojis",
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

const ALL_CAPABILITIES = { memory: true, memoryExtras: true, decisions: true };

const NO_CAPABILITIES = { memory: false, memoryExtras: false, decisions: false };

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

const CONNECTIONS = Option.some({
  SearchConnectorTools: stubTool(),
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
    repositories: [],
  };
});

interface BuildToolsOptions {
  readonly mode: CircleAgentTriggerMode;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly connections: Option.Option<Record<string, Tool>>;
  readonly audience?: CircleAudience;
  readonly scopes?: ReadonlyArray<MemoryScope>;
}

const buildTools = Effect.fn("test.buildTools")(function* ({
  mode,
  capabilities,
  connections,
  audience = ALL_HANDS_AUDIENCE,
  scopes = [WORKSPACE_SCOPE, CIRCLE_SCOPE],
}: BuildToolsOptions) {
  const outcome = yield* makeOutcomeTools({ mode, decisions: capabilities.decisions });

  return yield* buildCircleAgentTools({
    turnId: "turn-1",
    mode,
    capabilities,
    audience,
    memoryPermissions: yield* memoryPermissions(scopes),
    currentUser: BRUNO,
    connections,
    outcomeTools: outcome.tools,
  });
});

const sortedNames = (tools: object) => Array.sort(Object.keys(tools), Order.string);

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

interface Combination {
  readonly mode: CircleAgentTriggerMode;
  readonly capabilities: CircleAgentToolCapabilities;
  readonly withConnections: boolean;
}

const COMBINATIONS = Array.flatMap(["explicit", "implicit"] as const, (mode) =>
  Array.flatMap([false, true], (memory) =>
    Array.flatMap([false, true], (memoryExtras) =>
      Array.flatMap([false, true], (decisions) =>
        Array.map(
          [false, true],
          (withConnections): Combination => ({
            mode,
            capabilities: { memory, memoryExtras, decisions },
            withConnections,
          }),
        ),
      ),
    ),
  ),
);

const expectedNames = ({ mode, capabilities, withConnections }: Combination) =>
  Array.sort(
    Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
      READ_TOOLS,
      capabilities.memory ? MEMORY_READ_TOOLS : [],
      capabilities.memory && capabilities.memoryExtras ? MEMORY_EXTRAS_TOOLS : [],
      capabilities.memory ? MEMORY_WRITE_TOOLS : [],
      withConnections ? CONNECTION_TOOLS : [],
      ["Reply", "StartRun"],
      capabilities.decisions ? ["StartDecision"] : [],
      mode === "implicit" ? ["StayQuiet"] : [],
    ]),
    Order.string,
  );

const buildCombination = ({ mode, capabilities, withConnections }: Combination) =>
  buildTools({
    mode,
    capabilities,
    connections: withConnections ? CONNECTIONS : Option.none(),
  });

describe("buildCircleAgentTools tool names", () => {
  it.effect("offers only reads and the two main outcomes with every capability off", () =>
    Effect.gen(function* () {
      const tools = yield* buildTools({
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        connections: Option.none(),
      });

      expect(sortedNames(tools)).toStrictEqual([
        "FindInAsset",
        "FindInLink",
        "GetCircles",
        "GetConversation",
        "GetConversations",
        "ListCircleBookmarks",
        "Reply",
        "SearchReintersect",
        "StartRun",
        "ViewAsset",
        "ViewLink",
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
        "ExecuteConnectorTools",
        "ExploreRelations",
        "FindInAsset",
        "FindInLink",
        "FindPeople",
        "Forget",
        "GetCircles",
        "GetConversation",
        "GetConversations",
        "ListCircleBookmarks",
        "Remember",
        "Reply",
        "SearchConnectorTools",
        "SearchMemories",
        "SearchReintersect",
        "StartDecision",
        "StartRun",
        "StayQuiet",
        "ViewAsset",
        "ViewLink",
      ]);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("offers exactly the expected tools for every mode and capability combination", () =>
    Effect.gen(function* () {
      expect(COMBINATIONS).toHaveLength(32);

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

  it.effect("drops any tool that is not on the closed list", () =>
    Effect.gen(function* () {
      const outcome = yield* makeOutcomeTools({ mode: "explicit", decisions: false });

      const tools = yield* buildCircleAgentTools({
        turnId: "turn-1",
        mode: "explicit",
        capabilities: NO_CAPABILITIES,
        audience: ALL_HANDS_AUDIENCE,
        memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE]),
        currentUser: BRUNO,
        connections: Option.some({
          SearchConnectorTools: stubTool(),
          ExecuteConnectorTools: stubTool(),
          GetConnectorToolSchemas: stubTool(),
          InjectedConnectionTool: stubTool(),
        }),
        outcomeTools: {
          ...outcome.tools,
          TaskComplete: stubTool(),
          PromoteMemory: stubTool(),
          StayQuiet: stubTool(),
        },
      });

      expect(sortedNames(tools)).toStrictEqual(
        Array.sort([...READ_TOOLS, ...CONNECTION_TOOLS, "Reply", "StartRun"], Order.string),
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

        const opened = yield* callTool(inAllHands.GetConversation, {
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
          includeReplies: false,
        });
        const refused = yield* Effect.flip(
          callTool(inAllHands.GetConversation, {
            conversationId: testPostId(0),
            includeReplies: false,
          }),
        );
        const openedInFrens = yield* callTool(inFrens.GetConversation, {
          conversationId: testPostId(0),
          includeReplies: false,
        });
        const circles = yield* callTool(inAllHands.GetCircles, {});

        expect(opened).toMatchObject({ id: ALL_HANDS_DISCUSSION_POST_ID });
        expect(refused).toContain("ConversationNotFoundError");
        expect(openedInFrens).toMatchObject({ id: testPostId(0) });
        expect(circles).toMatchObject({ circles: [{ id: ALL_HANDS_TEAM_ID }] });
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

  it.effect("times out the connection search tool", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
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
      });

      const fiber = yield* Effect.fork(Effect.flip(callTool(tools.SearchConnectorTools, {})));

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.sum(TOOL_TIMEOUT, Duration.seconds(1)));

      expect(yield* Fiber.join(fiber)).toContain("within 20 seconds");
    }).pipe(Effect.provide(withoutDatabase({}))),
  );

  it.effect("leaves the outcome tools unwrapped", () =>
    Effect.gen(function* () {
      const outcome = yield* makeOutcomeTools({ mode: "implicit", decisions: true });

      const tools = yield* buildCircleAgentTools({
        turnId: "turn-1",
        mode: "implicit",
        capabilities: ALL_CAPABILITIES,
        audience: ALL_HANDS_AUDIENCE,
        memoryPermissions: yield* memoryPermissions([WORKSPACE_SCOPE, CIRCLE_SCOPE]),
        currentUser: BRUNO,
        connections: Option.none(),
        outcomeTools: outcome.tools,
      });

      expect(tools.Reply).toBe(outcome.tools.Reply);
      expect(tools.StartRun).toBe(outcome.tools.StartRun);
      expect(tools.StartDecision).toBe(outcome.tools.StartDecision);
      expect(tools.StayQuiet).toBe(outcome.tools.StayQuiet);
    }).pipe(Effect.provide(withoutDatabase({}))),
  );
});
