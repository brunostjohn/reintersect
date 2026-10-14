import type { Tool } from "ai";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { jsonSchema, tool } from "ai";
import { Deferred, Duration, Effect, Exit, Fiber, Option, Ref, Runtime, TestClock } from "effect";
import { vi } from "vitest";
import {
  CONNECTION_EXECUTE_TOOL_NAME,
  MAX_CONNECTION_WRITES,
  MAX_MEMORY_WRITES,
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

const testLayer = createAllDbsLayer({ seed: true });

const ISSUE_URL = "https://linear.app/acme/issue/ENG-1";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const createIssue = { tool_slug: "LINEAR_CREATE_ISSUE", arguments: { title: "Private title" } };

const updateIssue = { tool_slug: "LINEAR_UPDATE_ISSUE", arguments: { id: "ENG-1" } };

const listIssues = { tool_slug: "LINEAR_LIST_ISSUES", arguments: { query: "Private query" } };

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
    tools: { SearchConnectorTools: search, [CONNECTION_EXECUTE_TOOL_NAME]: stubTool(executeTool) },
    onLimitReached: Effect.void,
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

        expect(MAX_CONNECTION_WRITES).toBe(1);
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
    "refuses a second write in the same turn without running or recording it",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([createdIssue]),
        );

        yield* callTool(connections, { tools: [createIssue] });
        const refused = yield* callTool(connections, { tools: [updateIssue] });
        const actions = yield* listActions(turn.id);

        expect(refused).toMatchObject({ successful: false, data: null });
        expect(refused).toMatchObject({ error: expect.stringContaining("one change") });
        expect(executeTool).toHaveBeenCalledTimes(1);
        expect(actions.map(({ toolName }) => toolName)).toEqual(["LINEAR_CREATE_ISSUE"]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a whole call that asks for two writes and records nothing",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim("reply-a");
        const { connections, executeTool } = yield* connectionTools(turn.id, async () =>
          multiExecuteResult([createdIssue, createdIssue]),
        );

        const refused = yield* callTool(connections, { tools: [createIssue, updateIssue] });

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

        yield* recordActionStarted({
          turnId: turn.id,
          kind: "connection",
          effect: "write",
          toolkit: "linear",
          toolName: "LINEAR_CREATE_ISSUE",
        });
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
        expect((yield* listActions(turn.id)).map(({ effect }) => effect)).toEqual([
          "write",
          "read",
        ]);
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
          tools: { Remember: stubTool(remember) },
          onLimitReached: Effect.void,
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* callTool(tools.Remember, { text: "Fact", kind: "knowledge", scope: "circle" });
        yield* callTool(tools.Remember, { text: "Fact", kind: "knowledge", scope: "circle" });

        expect(remember).toHaveBeenCalledTimes(MAX_MEMORY_WRITES);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records Remember and Forget and refuses the third memory write",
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
          tools: { Remember: stubTool(remember), Forget: stubTool(forget) },
          onLimitReached: Ref.set(limitHit, true),
          store: CIRCLE_AGENT_ACTION_STORE,
        });

        yield* callTool(tools.Remember, {
          text: "Private fact",
          kind: "knowledge",
          scope: "circle",
        });
        yield* TestClock.adjust("1 second");
        yield* callTool(tools.Forget, { memoryId: "memory-0" });
        const beforeLimit = yield* Ref.get(limitHit);

        const refused = yield* Effect.flip(
          callTool(tools.Remember, { text: "Another fact", kind: "knowledge", scope: "circle" }),
        );
        const actions = yield* listActions(turn.id);

        expect(beforeLimit).toBe(false);
        expect(yield* Ref.get(limitHit)).toBe(true);
        expect(MAX_MEMORY_WRITES).toBe(2);
        expect(remember).toHaveBeenCalledTimes(1);
        expect(forget).toHaveBeenCalledTimes(1);
        expect(refused.error).toMatchObject({ message: expect.stringContaining("twice") });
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
          tools: {
            Remember: stubTool(() => Promise.reject(refusal)),
          },
          onLimitReached: Effect.void,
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
          tools: { Forget: stubTool(forget) },
          onLimitReached: Effect.void,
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
          tools: { Forget: stubTool(() => Promise.reject(refusal)) },
          onLimitReached: Effect.void,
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
