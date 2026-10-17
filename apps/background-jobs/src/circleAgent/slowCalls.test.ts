import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { Tool } from "ai";
import type { AgentActionStore } from "./ledgerTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { describe, expect, it } from "@effect/vitest";
import { ConversationType, PrismaService } from "@reintersect/database";
import { ConnectedToolExecuteCatalog, type ConnectedToolRef } from "@reintersect/effect/services";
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
  Ref,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { SLOW_APP_ACKNOWLEDGEMENT } from "./copy";
import { CONNECTION_EXECUTE_TOOL_NAME, TOOL_TIMEOUT, withActionLedger } from "./ledgerTools";
import { CircleAgentChoice, makeOutcomeTools } from "./outcomeTools";
import { CommittedStartedActionId } from "./turnTypes";

const REQUEST = "@Reintersect what did Granola say about the launch? File it in Linear.";

const CONTINUED_LEAD = "A connected app didn't answer in time, so this run picks up its calls.";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const ACTOR = { memberId: "member-1", orgId: "org-1", personalConnections: true };

const READ_ONLY_SLUGS: ReadonlyArray<string> = ["mcp_granola__list_notes"];

const listNotes = { tool_slug: "mcp_granola__list_notes", arguments: { query: "launch" } };

const createIssue = {
  tool_slug: "LINEAR_CREATE_ISSUE",
  arguments: { title: "Launch notes" },
  auth: "user",
};

const listedNotes = {
  successful: true,
  error: null,
  data: { results: [{ index: 0, error: null, response: { successful: true, data: {} } }] },
};

const CatalogStub = Layer.succeed(ConnectedToolExecuteCatalog, {
  resolve: (slug) =>
    Effect.succeed<ConnectedToolRef>({
      source: "composio",
      slug,
      toolkit: "linear",
      version: "20260101_00",
      readOnly: READ_ONLY_SLUGS.includes(slug),
      destructive: false,
      noAuth: false,
      inputSchema: {},
    }),
  suggest: () => Effect.succeed([]),
  removeTool: () => Effect.void,
  updateToolVersion: () => Effect.void,
  recordConnectionFailure: () => Effect.void,
});

const testLayer = Layer.merge(CatalogStub, Layer.succeed(PrismaService, {} as never));

const memoryActionStore = Effect.gen(function* () {
  const rows = yield* Ref.make<ReadonlyArray<CircleAgentActionRecord>>([]);

  const store: AgentActionStore = {
    listActions: () => Effect.map(Ref.get(rows), (current) => Array.copy(current)),
    recordActionStarted: ({ kind, effect, toolkit, toolName }) =>
      Ref.modify(rows, (current) => {
        const row: CircleAgentActionRecord = {
          id: `action-${current.length}`,
          kind,
          effect,
          toolkit: Option.fromNullable(toolkit),
          toolName,
          status: "started",
          targetUrl: Option.none(),
          targetRef: Option.none(),
          failureCategory: Option.none(),
          createdAt: new Date(0),
          completedAt: Option.none(),
        };

        return [CommittedStartedActionId(row.id), Array.append(current, row)] as const;
      }),
    recordActionFinished: ({ actionId, status, targetUrl, targetRef, failureCategory }) =>
      Ref.modify(rows, (current) => {
        const open = (row: CircleAgentActionRecord) =>
          row.id === actionId && row.status === "started";

        return [
          Array.some(current, open),
          Array.map(current, (row) =>
            open(row)
              ? {
                  ...row,
                  status,
                  targetUrl,
                  targetRef,
                  failureCategory,
                  completedAt: Option.some(new Date(0)),
                }
              : row,
          ),
        ] as const;
      }),
  };

  return { store, actions: Ref.get(rows) };
});

const stubTool = (execute: (input: unknown) => Promise<unknown>) =>
  tool({ inputSchema: jsonSchema({ type: "object" }), execute });

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

const hangingCall = (invoked: Deferred.Deferred<void>) => () => {
  Deferred.unsafeDone(invoked, Exit.void);

  return new Promise<unknown>(() => undefined);
};

interface TurnToolsOptions {
  readonly execute: (input: unknown) => Promise<unknown>;
  readonly remember?: (input: unknown) => Promise<unknown>;
  readonly mode?: CircleAgentTrigger;
}

const turnTools = Effect.fn("test.slowCalls.turnTools")(function* ({
  execute,
  remember = async () => ({ remembered: true, memoryId: "memory-1", storedScope: "circle" }),
  mode = "explicit",
}: TurnToolsOptions) {
  const { store, actions } = yield* memoryActionStore;
  const outcome = yield* makeOutcomeTools({
    mode,
    decisions: false,
    handoff: "unavailable",
    emoji: { cap: 0, usable: [] },
    limitReached: Effect.succeed(false),
    request: REQUEST,
    requestAsks: false,
    requestNamesAgents: [],
  });
  const executeTool = vi.fn(execute);
  const tools = yield* withActionLedger({
    turnId: "turn-1",
    actor: ACTOR,
    tools: {
      [CONNECTION_EXECUTE_TOOL_NAME]: stubTool(executeTool),
      Remember: stubTool(remember),
      ...outcome.tools,
    },
    onLimitReached: Effect.void,
    onSlowCall: outcome.handOffSlowCall,
    store,
  });

  return { tools, executeTool, actions, choice: outcome.choice };
});

const pastTheCap = Duration.sum(TOOL_TIMEOUT, Duration.seconds(1));

const continuedRun = (brief: string) =>
  Option.some(
    CircleAgentChoice.StartRun({
      acknowledgement: SLOW_APP_ACKNOWLEDGEMENT,
      brief,
      agent: ConversationType.reintersect,
    }),
  );

describe("slow connected calls", () => {
  it.effect("hands a slow connected read to a run with the request and the call to redo", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const { tools, executeTool, actions, choice } = yield* turnTools({
        execute: hangingCall(invoked),
      });

      const fiber = yield* Effect.fork(
        callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [listNotes] }),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(pastTheCap);

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        successful: false,
        error: expect.stringContaining("continues in a run"),
      });
      expect(executeTool).toHaveBeenCalledTimes(1);
      expect(yield* actions).toMatchObject([
        { effect: "read", status: "failed", failureCategory: Option.some("timeout") },
      ]);
      expect(yield* choice).toStrictEqual(
        continuedRun(
          [REQUEST, CONTINUED_LEAD, `Run this read again: ${JSON.stringify(listNotes)}`].join("\n"),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("refuses an inline answer after the handoff and adds the call to the run's brief", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const { tools, choice } = yield* turnTools({ execute: hangingCall(invoked) });

      const fiber = yield* Effect.fork(
        callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [listNotes] }),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(pastTheCap);
      yield* Fiber.join(fiber);

      const refused = yield* callTool(tools.Reply, { message: "Granola says Friday." });
      const started = yield* callTool(tools.StartRun, {
        acknowledgement: "Granola is slow today, so I'm finishing this in a run.",
        brief: "Read what Granola has on the launch and file it in Linear.",
      });

      expect(refused).toMatchObject({
        recorded: false,
        message: expect.stringContaining("continues in a run"),
      });
      expect(started).toMatchObject({ recorded: true });
      expect(yield* choice).toStrictEqual(
        Option.some(
          CircleAgentChoice.StartRun({
            acknowledgement: "Granola is slow today, so I'm finishing this in a run.",
            brief: [
              "Read what Granola has on the launch and file it in Linear.",
              CONTINUED_LEAD,
              `Run this read again: ${JSON.stringify(listNotes)}`,
            ].join("\n"),
            agent: ConversationType.reintersect,
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands a slow write to a run as unconfirmed and never runs it again inline", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const { tools, executeTool, actions, choice } = yield* turnTools({
        execute: hangingCall(invoked),
      });

      const fiber = yield* Effect.fork(
        callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [createIssue] }),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(pastTheCap);

      const handedOff = yield* Fiber.join(fiber);
      const retried = yield* callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], {
        tools: [createIssue],
      });

      expect(handedOff).toMatchObject({ error: expect.stringContaining("continues in a run") });
      expect(retried).toMatchObject({
        successful: false,
        error: expect.stringContaining("already continues in a run"),
      });
      expect(executeTool).toHaveBeenCalledTimes(1);
      expect(yield* actions).toMatchObject([
        { effect: "write", status: "started", completedAt: Option.none() },
      ]);
      expect(yield* choice).toStrictEqual(
        continuedRun(
          [
            REQUEST,
            CONTINUED_LEAD,
            `This change was sent and may already have gone through. Check Linear for it first and run it only if it isn't there: ${JSON.stringify(createIssue)}`,
          ].join("\n"),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a call that answers inside the cap inline", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const answer = yield* Deferred.make<unknown>();

      const { tools, executeTool, actions, choice } = yield* turnTools({
        execute: () => {
          Deferred.unsafeDone(invoked, Exit.void);

          return Effect.runPromise(Deferred.await(answer));
        },
      });

      const fiber = yield* Effect.fork(
        callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [listNotes] }),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.subtract(TOOL_TIMEOUT, Duration.seconds(1)));
      yield* Deferred.succeed(answer, listedNotes);

      const result = yield* Fiber.join(fiber);
      const replied = yield* callTool(tools.Reply, {
        message: "Granola has the launch on Friday.",
      });

      expect(result).toStrictEqual(listedNotes);
      expect(executeTool).toHaveBeenCalledTimes(1);
      expect(yield* actions).toMatchObject([{ effect: "read", status: "succeeded" }]);
      expect(replied).toMatchObject({ recorded: true });
      expect(yield* choice).toStrictEqual(
        Option.some(CircleAgentChoice.Reply({ message: "Granola has the launch on Friday." })),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the inline timeout when no run can take the work", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const { tools, choice } = yield* turnTools({
        execute: hangingCall(invoked),
        mode: "checkBack",
      });

      const fiber = yield* Effect.fork(
        callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [listNotes] }),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(pastTheCap);

      expect(yield* Fiber.join(fiber)).toMatchObject({
        error: expect.stringContaining("say the result is unconfirmed"),
      });
      expect(yield* choice).toStrictEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the 20 second cap on a memory write and hands nothing to a run", () =>
    Effect.gen(function* () {
      const invoked = yield* Deferred.make<void>();
      const { tools, executeTool, choice } = yield* turnTools({
        execute: async () => listedNotes,
        remember: hangingCall(invoked),
      });

      const fiber = yield* Effect.fork(
        Effect.flip(callTool(tools.Remember, { text: "The launch is Friday." })),
      );

      yield* Deferred.await(invoked);
      yield* Effect.yieldNow();
      yield* TestClock.adjust(Duration.subtract(TOOL_TIMEOUT, Duration.seconds(1)));
      yield* Effect.yieldNow();

      expect(Option.isNone(yield* Fiber.poll(fiber))).toBe(true);

      yield* TestClock.adjust(Duration.seconds(2));

      expect(yield* Fiber.join(fiber)).toContain("Memory did not answer within 20 seconds");
      expect(yield* choice).toStrictEqual(Option.none());
      expect(
        yield* callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], { tools: [listNotes] }),
      ).toStrictEqual(listedNotes);
      expect(executeTool).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(testLayer)),
  );
});
