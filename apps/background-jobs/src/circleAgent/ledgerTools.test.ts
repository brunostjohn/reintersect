import type { Tool } from "ai";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  ConnectedToolCatalogUnavailableError,
  ConnectedToolExecuteCatalog,
  ConnectedToolNotFoundError,
  type ConnectedToolRef,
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
  Match,
  Option,
  Ref,
  Runtime,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { READ_ONLY_REFUSAL_MESSAGE } from "#ai/connectedTools/executeConstants";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  CONNECTION_LIMIT_MESSAGE,
  MAX_CONNECTION_WRITES,
  MAX_MEMORY_WRITES,
  MEMORY_LIMIT_MESSAGE,
  TOOL_TIMEOUT,
  withActionLedger,
} from "./ledgerTools";
import {
  CIRCLE_AGENT_ACTION_STORE,
  circleAgentSourceKey,
  claimTurn,
  listActions,
  recordActionStarted,
} from "./turnState";

const TEST_TIMEOUT = { timeout: 30_000 };

const READ_ONLY_SLUGS: ReadonlyArray<string> = ["LINEAR_LIST_ISSUES", "mcp_granola__list_notes"];

const GONE_SLUG = "LINEAR_ARCHIVED_TOOL";

const UNCHECKED_SLUG = "LINEAR_UNCHECKED_TOOL";

const catalogRefOf = (slug: string): ConnectedToolRef =>
  slug.startsWith("mcp_")
    ? {
        source: "mcp",
        slug,
        connectorId: "connector-granola",
        connectorName: "Granola",
        toolName: slug,
        readOnly: READ_ONLY_SLUGS.includes(slug),
        destructive: false,
        requiresApproval: false,
        inputSchema: {},
      }
    : {
        source: "composio",
        slug,
        toolkit: "linear",
        version: "20260101_00",
        readOnly: READ_ONLY_SLUGS.includes(slug),
        destructive: false,
        noAuth: false,
        inputSchema: {},
      };

const CatalogStub = Layer.succeed(ConnectedToolExecuteCatalog, {
  resolve: (slug) =>
    Match.value(slug).pipe(
      Match.when(GONE_SLUG, () =>
        Effect.fail(new ConnectedToolNotFoundError({ slug, didYouMean: [] })),
      ),
      Match.when(UNCHECKED_SLUG, () =>
        Effect.fail(
          new ConnectedToolCatalogUnavailableError({
            dependency: "search-index",
            message: "Tool search is unavailable right now.",
          }),
        ),
      ),
      Match.orElse(() => Effect.succeed(catalogRefOf(slug))),
    ),
  suggest: () => Effect.succeed([]),
  removeTool: () => Effect.void,
  updateToolVersion: () => Effect.void,
  recordConnectionFailure: () => Effect.void,
});

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), CatalogStub);

const ACTOR = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, personalConnections: true };

const ISSUE_URL = "https://linear.app/acme/issue/ENG-1";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const NO_SLOW_CALL_HANDOFF = () => Effect.succeed(false);

const createIssue = { tool_slug: "LINEAR_CREATE_ISSUE", arguments: { title: "Private title" } };

const updateIssue = { tool_slug: "LINEAR_UPDATE_ISSUE", arguments: { id: "ENG-1" } };

const listIssues = { tool_slug: "LINEAR_LIST_ISSUES", arguments: { query: "Private query" } };

const createNote = { tool_slug: "mcp_granola__create_note", arguments: { title: "Private note" } };

const listNotes = { tool_slug: "mcp_granola__list_notes", arguments: {} };

const goneTool = { tool_slug: GONE_SLUG, arguments: {} };

const uncheckedTool = { tool_slug: UNCHECKED_SLUG, arguments: {} };

const createdIssue = {
  successful: true,
  error: null,
  data: { url: ISSUE_URL, identifier: "ENG-1", title: "Private title" },
};

const listedIssues = { successful: true, error: null, data: { issues: [] } };

const multiExecuteResult = (responses: ReadonlyArray<unknown>) => ({
  successful: true,
  error: null,
  data: {
    results: responses.map((response, index) => ({ index, error: null, response })),
  },
});

const claim = (replyId: string) =>
  claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId }),
    organizationId: REINTERSECT_ORG_ID,
    postId: testPostId(0),
    sourceReplyId: replyId,
    threadRootId: null,
    triggeredByMemberId: BRUNO_MEMBER_ID,
    trigger: "explicit",
  });

const stubTool = (execute: (input: unknown) => Promise<unknown>) =>
  tool({ inputSchema: jsonSchema({ type: "object" }), execute });

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise(() => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)));

const connectionTools = Effect.fn("test.connectionTools")(function* (
  turnId: string,
  execute: (input: unknown) => Promise<unknown>,
) {
  const search = stubTool(async () => ({ successful: true, data: {} }));
  const executeTool = vi.fn(execute);

  const tools = yield* withActionLedger({
    turnId,
    actor: ACTOR,
    tools: { SearchConnectorTools: search, [CONNECTION_EXECUTE_TOOL_NAME]: stubTool(executeTool) },
    onLimitReached: Effect.void,
    onSlowCall: NO_SLOW_CALL_HANDOFF,
    store: CIRCLE_AGENT_ACTION_STORE,
  });

  return { search, executeTool, tools, connections: tools[CONNECTION_EXECUTE_TOOL_NAME] };
});

const turnStatus = Effect.fn("test.turnStatus")(function* (turnId: string) {
  const db = yield* PrismaService;

  const turn = yield* db.circleAgentTurn.findUniqueOrThrow({ where: { id: turnId } });

  return turn.status;
});

describe("withActionLedger connection execution", () => {
  it.effect(
    "commits a write's ledger row before the tool runs, then records only its target",
    () =>
      Effect.gen(function* () {
        const runtime = yield* Effect.runtime<PrismaService>();

        const turn = yield* claim("reply-a");
        const seen = vi.fn();
        const { connections, executeTool } = yield* connectionTools(turn.id, async () => {
          seen(await Runtime.runPromise(runtime)(listActions(turn.id)));

          return multiExecuteResult([createdIssue]);
        });

        const result = yield* callTool(connections, { tools: [createIssue] });
        const actions = yield* listActions(turn.id);

        expect(MAX_CONNECTION_WRITES).toBe(3);
        expect(executeTool).toHaveBeenCalledTimes(1);
        expect(seen.mock.calls[0]?.[0]).toMatchObject([
          {
            kind: "connection",
            effect: "write",
            status: "started",
            toolName: "LINEAR_CREATE_ISSUE",
          },
        ]);
        expect(result).toEqual(multiExecuteResult([createdIssue]));
        expect(actions).toMatchObject([
          {
            kind: "connection",
            effect: "write",
            status: "succeeded",
            toolkit: Option.some("linear"),
            targetUrl: Option.some(ISSUE_URL),
            targetRef: Option.some("ENG-1"),
            failureCategory: Option.none(),
          },
        ]);
        expect(JSON.stringify(actions)).not.toContain("Private");
        expect(yield* turnStatus(turn.id)).toBe("acting");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a write past the limit in the same turn without running or recording it",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([createdIssue]),
        );

        yield* Effect.replicateEffect(
          callTool(connections, { tools: [createIssue] }),
          MAX_CONNECTION_WRITES,
        );
        const refused = yield* callTool(connections, { tools: [updateIssue] });
        const actions = yield* listActions(turn.id);

        expect(refused).toMatchObject({ successful: false, data: null });
        expect(refused).toMatchObject({ error: CONNECTION_LIMIT_MESSAGE });
        expect(CONNECTION_LIMIT_MESSAGE).toContain(`up to ${MAX_CONNECTION_WRITES} changes`);
        expect(executeTool).toHaveBeenCalledTimes(MAX_CONNECTION_WRITES);
        expect(actions.map(({ toolName }) => toolName)).toEqual(
          Array.replicate("LINEAR_CREATE_ISSUE", MAX_CONNECTION_WRITES),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a whole call that asks for more writes than the limit and records nothing",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult(Array.replicate(createdIssue, MAX_CONNECTION_WRITES + 1)),
        );

        const refused = yield* callTool(connections, {
          tools: Array.append(Array.replicate(createIssue, MAX_CONNECTION_WRITES), updateIssue),
        });

        expect(refused).toMatchObject({ successful: false });
        expect(executeTool).not.toHaveBeenCalled();
        expect(yield* listActions(turn.id)).toEqual([]);
        expect(yield* turnStatus(turn.id)).toBe("pending");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "runs and records a call with one read and one write",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([listedIssues, createdIssue]),
        );

        yield* callTool(connections, { tools: [listIssues, createIssue] });
        const actions = yield* listActions(turn.id);

        expect(executeTool).toHaveBeenCalledTimes(1);
        expect(actions.map(({ effect, status }) => ({ effect, status }))).toEqual(
          expect.arrayContaining([
            { effect: "read", status: "succeeded" },
            { effect: "write", status: "succeeded" },
          ]),
        );
        expect(actions).toHaveLength(2);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps the write limit across a retried attempt of the same turn",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");

        yield* Effect.replicateEffect(
          recordActionStarted({
            turnId: turn.id,
            kind: "connection",
            effect: "write",
            toolkit: "linear",
            toolName: "LINEAR_CREATE_ISSUE",
          }),
          MAX_CONNECTION_WRITES,
        );
        yield* TestClock.adjust("1 second");

        const retried = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(retried.id, async () =>
          multiExecuteResult([listedIssues]),
        );

        const refused = yield* callTool(connections, { tools: [createIssue] });

        expect(refused).toMatchObject({ successful: false });
        expect(executeTool).not.toHaveBeenCalled();

        yield* callTool(connections, { tools: [listIssues] });

        expect(executeTool).toHaveBeenCalledTimes(1);
        expect((yield* listActions(turn.id)).map(({ effect }) => effect)).toEqual(
          Array.append(Array.replicate("write", MAX_CONNECTION_WRITES), "read"),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "finishes a failed item as failed with its category",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections } = yield* connectionTools(turn.id, async () => ({
          successful: true,
          error: null,
          data: {
            results: [
              {
                index: 0,
                error: "403 Forbidden: you do not have access to this team",
                response: { successful: false, data: {} },
              },
            ],
          },
        }));

        yield* callTool(connections, { tools: [createIssue] });

        expect(yield* listActions(turn.id)).toMatchObject([
          { status: "failed", failureCategory: Option.some("no_permission") },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "finishes every item as failed when the call throws",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const thrown = new Error("Connected account not found for linear");
        const { connections } = yield* connectionTools(turn.id, () => Promise.reject(thrown));

        const failure = yield* Effect.flip(callTool(connections, { tools: [createIssue] }));

        expect(failure.error).toBe(thrown);
        expect(yield* listActions(turn.id)).toMatchObject([
          { effect: "write", status: "failed", failureCategory: Option.some("not_connected") },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves a timed-out write started and fails a timed-out read",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const invoked = yield* Deferred.make<void>();
        const { connections } = yield* connectionTools(turn.id, () => {
          Deferred.unsafeDone(invoked, Exit.void);

          return new Promise<unknown>(() => undefined);
        });

        const fiber = yield* Effect.fork(
          callTool(connections, { tools: [createIssue, listIssues] }),
        );

        yield* Deferred.await(invoked);
        yield* Effect.yieldNow();
        yield* TestClock.adjust(Duration.sum(TOOL_TIMEOUT, Duration.seconds(1)));

        const result = yield* Fiber.join(fiber);
        const actions = yield* listActions(turn.id);

        expect(result).toMatchObject({ successful: false, error: expect.stringContaining("20") });
        expect(actions.find(({ effect }) => effect === "write")).toMatchObject({
          status: "started",
          completedAt: Option.none(),
        });
        expect(actions.find(({ effect }) => effect === "read")).toMatchObject({
          status: "failed",
          failureCategory: Option.some("timeout"),
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts MCP connector writes against the same connection limit",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([
            listedIssues,
            ...Array.replicate(createdIssue, MAX_CONNECTION_WRITES),
          ]),
        );

        yield* callTool(connections, {
          tools: [listNotes, ...Array.replicate(createNote, MAX_CONNECTION_WRITES)],
        });
        const refused = yield* callTool(connections, { tools: [createIssue] });
        const actions = yield* listActions(turn.id);

        expect(executeTool).toHaveBeenCalledTimes(1);
        expect(refused).toMatchObject({ error: CONNECTION_LIMIT_MESSAGE });
        expect(actions.map(({ effect, toolkit }) => ({ effect, toolkit }))).toEqual(
          expect.arrayContaining([
            { effect: "read", toolkit: Option.some("granola") },
            { effect: "write", toolkit: Option.some("granola") },
          ]),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts an item the catalog can't check as a write",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([createdIssue]),
        );

        const refused = yield* callTool(connections, {
          tools: [uncheckedTool, ...Array.replicate(createIssue, MAX_CONNECTION_WRITES)],
        });

        expect(refused).toMatchObject({ successful: false });
        expect(executeTool).not.toHaveBeenCalled();
        expect(yield* listActions(turn.id)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "lets a tool that no longer exists through as a read so the executor explains it",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([listedIssues, createdIssue]),
        );

        yield* callTool(connections, { tools: [goneTool, createIssue] });

        expect(executeTool).toHaveBeenCalledTimes(1);
        expect((yield* listActions(turn.id)).map(({ effect }) => effect).sort()).toEqual([
          "read",
          "write",
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "passes the search tool through unwrapped and unrecorded",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { search, tools } = yield* connectionTools(turn.id, async () => ({}));

        yield* callTool(tools.SearchConnectorTools, { queries: [] });

        expect(tools.SearchConnectorTools).toBe(search);
        expect(yield* listActions(turn.id)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("withActionLedger integration block inserts", () => {
  const INSERT_TOOL = "integration_insert_quick-polls_poll";

  const inserted = { status: "inserted", block: { blockId: "block-1" } };

  it.effect(
    "records each insert as a connection change with the block as its target up to the limit",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-insert-a");
        const insert = vi.fn(async () => inserted);
        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: { [INSERT_TOOL]: stubTool(insert) },
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        const admitted = yield* Effect.replicateEffect(
          callTool(tools[INSERT_TOOL], { props: {} }),
          MAX_CONNECTION_WRITES,
        );
        const refused = yield* callTool(tools[INSERT_TOOL], { props: {} });
        const actions = yield* listActions(turn.id);

        expect(admitted).toEqual(Array.replicate(inserted, MAX_CONNECTION_WRITES));
        expect(refused).toEqual({ status: "failed", reason: "limit-reached" });
        expect(insert).toHaveBeenCalledTimes(MAX_CONNECTION_WRITES);
        expect(actions).toMatchObject(
          Array.replicate(
            {
              kind: "connection",
              effect: "write",
              status: "succeeded",
              toolkit: Option.some("integration"),
              toolName: INSERT_TOOL,
              targetRef: Option.some("block-1"),
            },
            MAX_CONNECTION_WRITES,
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses an insert once connected-app writes reach the limit in the same turn",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-insert-b");
        const insert = vi.fn(async () => inserted);
        const limit = yield* Ref.make(false);
        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: {
            [CONNECTION_EXECUTE_TOOL_NAME]: stubTool(async () =>
              multiExecuteResult(Array.replicate(createdIssue, MAX_CONNECTION_WRITES)),
            ),
            [INSERT_TOOL]: stubTool(insert),
          },
          onLimitReached: Ref.set(limit, true),
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], {
          tools: Array.replicate(createIssue, MAX_CONNECTION_WRITES),
        });

        const refused = yield* callTool(tools[INSERT_TOOL], { props: {} });

        expect(refused).toEqual({ status: "failed", reason: "limit-reached" });
        expect(insert).not.toHaveBeenCalled();
        expect(yield* Ref.get(limit)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("withActionLedger memory writes", () => {
  it.effect(
    "leaves pins and check backs out of the memory budget",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const remember = vi.fn(async () => ({ remembered: true, memoryId: "memory-1" }));

        yield* recordActionStarted({
          turnId: turn.id,
          kind: "bookmark",
          effect: "write",
          toolkit: null,
          toolName: "PinToCircle",
        });
        yield* recordActionStarted({
          turnId: turn.id,
          kind: "checkBack",
          effect: "write",
          toolkit: null,
          toolName: "ScheduleCheckBack",
        });

        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: { Remember: stubTool(remember) },
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* Effect.replicateEffect(
          callTool(tools.Remember, { text: "Fact", kind: "knowledge", scope: "circle" }),
          MAX_MEMORY_WRITES,
        );

        expect(remember).toHaveBeenCalledTimes(MAX_MEMORY_WRITES);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records Remember and Forget and refuses a memory write past the limit",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const remember = vi.fn(async () => ({
          remembered: true,
          memoryId: "memory-1",
          storedScope: "circle",
        }));
        const forget = vi.fn(async () => ({ forgotten: true }));
        const limitHit = yield* Ref.make(false);

        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: { Remember: stubTool(remember), Forget: stubTool(forget) },
          onLimitReached: Ref.set(limitHit, true),
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* callTool(tools.Remember, {
          text: "Private fact",
          kind: "knowledge",
          scope: "circle",
        });
        yield* TestClock.adjust("1 second");
        yield* callTool(tools.Forget, { memoryId: "memory-0" });
        yield* TestClock.adjust("1 second");
        yield* callTool(tools.Remember, {
          text: "Private second fact",
          kind: "knowledge",
          scope: "circle",
        });
        const beforeLimit = yield* Ref.get(limitHit);

        const refused = yield* Effect.flip(
          callTool(tools.Remember, { text: "Another fact", kind: "knowledge", scope: "circle" }),
        );
        const actions = yield* listActions(turn.id);

        expect(beforeLimit).toBe(false);
        expect(yield* Ref.get(limitHit)).toBe(true);
        expect(MAX_MEMORY_WRITES).toBe(3);
        expect(remember).toHaveBeenCalledTimes(2);
        expect(forget).toHaveBeenCalledTimes(1);
        expect(refused.error).toMatchObject({
          message: expect.stringContaining(MEMORY_LIMIT_MESSAGE),
        });
        expect(MEMORY_LIMIT_MESSAGE).toContain(`up to ${MAX_MEMORY_WRITES} times`);
        expect(actions).toMatchObject([
          {
            kind: "remember",
            effect: "write",
            toolkit: Option.none(),
            toolName: "Remember",
            status: "succeeded",
            targetRef: Option.some("memory-1"),
          },
          {
            kind: "forget",
            toolName: "Forget",
            status: "succeeded",
            targetRef: Option.some("memory-0"),
          },
          {
            kind: "remember",
            toolName: "Remember",
            status: "succeeded",
            targetRef: Option.some("memory-1"),
          },
        ]);
        expect(JSON.stringify(actions)).not.toContain("Private");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records a refusal from the memory tool as rejected and passes the refusal on",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const refusal = new Error(
          JSON.stringify({ error: { guidance: "Only circle facts can be written here." } }),
        );

        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: {
            Remember: stubTool(() => Promise.reject(refusal)),
          },
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        const failure = yield* Effect.flip(callTool(tools.Remember, { text: "Private fact" }));

        expect(failure.error).toBe(refusal);
        expect(yield* listActions(turn.id)).toMatchObject([
          { kind: "remember", status: "failed", failureCategory: Option.some("rejected") },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records the forgotten memory id and nothing else from the arguments",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const forget = vi.fn(async () => ({ forgotten: true }));

        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: { Forget: stubTool(forget) },
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* callTool(tools.Forget, {
          memoryId: "memory-7",
          reason: "Private reason text",
          note: "Private extra field",
        });
        const actions = yield* listActions(turn.id);

        expect(forget).toHaveBeenCalledTimes(1);
        expect(actions).toMatchObject([
          {
            kind: "forget",
            status: "succeeded",
            targetUrl: Option.none(),
            targetRef: Option.some("memory-7"),
          },
        ]);
        expect(JSON.stringify(actions)).not.toContain("Private");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records the memory id when Forget is refused by the tool",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const refusal = new Error(
          JSON.stringify({
            error: { guidance: "A personal fact can only be removed by its owner." },
          }),
        );

        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: ACTOR,
          tools: { Forget: stubTool(() => Promise.reject(refusal)) },
          onLimitReached: Effect.void,
          onSlowCall: NO_SLOW_CALL_HANDOFF,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        const failure = yield* Effect.flip(
          callTool(tools.Forget, { memoryId: "memory-9", reason: "Private reason text" }),
        );
        const actions = yield* listActions(turn.id);

        expect(failure.error).toBe(refusal);
        expect(actions).toMatchObject([
          {
            kind: "forget",
            status: "failed",
            failureCategory: Option.some("rejected"),
            targetRef: Option.some("memory-9"),
          },
        ]);
        expect(JSON.stringify(actions)).not.toContain("Private");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("withActionLedger in read-only turns", () => {
  const readOnlyConnectionTools = Effect.fn("test.readOnlyConnectionTools")(function* (
    turnId: string,
    execute: (input: unknown) => Promise<unknown>,
  ) {
    const executeTool = vi.fn(execute);
    const limitHit = yield* Ref.make(false);

    const tools = yield* withActionLedger({
      turnId,
      actor: { ...ACTOR, readOnly: true },
      tools: { [CONNECTION_EXECUTE_TOOL_NAME]: stubTool(executeTool) },
      connectionWriteLimit: 0,
      onLimitReached: Ref.set(limitHit, true),
      onSlowCall: NO_SLOW_CALL_HANDOFF,
      store: CIRCLE_AGENT_ACTION_STORE,
    });

    return { executeTool, limitHit, connections: tools[CONNECTION_EXECUTE_TOOL_NAME] };
  });

  it.effect(
    "refuses every write at a limit of 0 without running it, then lets a read through",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-read-only-a");
        const { connections, executeTool, limitHit } = yield* readOnlyConnectionTools(
          turn.id,
          async () => multiExecuteResult([listedIssues]),
        );

        const refused = yield* callTool(connections, { tools: [listIssues, createIssue] });

        expect(refused).toEqual({
          data: null,
          error: READ_ONLY_REFUSAL_MESSAGE,
          successful: false,
          logId: null,
        });
        expect(executeTool).not.toHaveBeenCalled();
        expect(yield* listActions(turn.id)).toEqual([]);
        expect(yield* Ref.get(limitHit)).toBe(false);

        yield* callTool(connections, { tools: [listIssues] });

        expect(executeTool).toHaveBeenCalledTimes(1);
        expect((yield* listActions(turn.id)).map(({ effect }) => effect)).toEqual(["read"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts a tool that no longer exists as a write",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-read-only-b");
        const { connections, executeTool } = yield* readOnlyConnectionTools(turn.id, async () =>
          multiExecuteResult([listedIssues]),
        );

        const refused = yield* callTool(connections, { tools: [goneTool] });

        expect(refused).toMatchObject({ successful: false, error: READ_ONLY_REFUSAL_MESSAGE });
        expect(executeTool).not.toHaveBeenCalled();
        expect(yield* listActions(turn.id)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "counts an item the catalog can't check as a write",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-read-only-c");
        const { connections, executeTool } = yield* readOnlyConnectionTools(turn.id, async () =>
          multiExecuteResult([listedIssues]),
        );

        const refused = yield* callTool(connections, { tools: [uncheckedTool] });

        expect(refused).toMatchObject({ successful: false, error: READ_ONLY_REFUSAL_MESSAGE });
        expect(executeTool).not.toHaveBeenCalled();
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses MCP connector writes the same way",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-read-only-d");
        const { connections, executeTool } = yield* readOnlyConnectionTools(turn.id, async () =>
          multiExecuteResult([listedIssues]),
        );

        const refused = yield* callTool(connections, { tools: [createNote] });

        expect(refused).toMatchObject({ successful: false, error: READ_ONLY_REFUSAL_MESSAGE });
        expect(executeTool).not.toHaveBeenCalled();

        yield* callTool(connections, { tools: [listNotes] });

        expect(executeTool).toHaveBeenCalledTimes(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
