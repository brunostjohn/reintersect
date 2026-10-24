import type { ConnectedToolRef } from "@reintersect/effect/services";
import type { DirectMessagePair } from "#services/reintersectSearch/types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { ConnectedToolExecuteCatalog } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { jsonSchema, type Tool, tool } from "ai";
import { Array, Deferred, Duration, Effect, Exit, Fiber, Layer, Record, TestClock } from "effect";
import { vi } from "vitest";
import { recordDmReads } from "#circleAgent/dmReach/index";
import { DM_TAINTED_TOOL_NAMES, dmTaintRefusal, makeDmTaintGate } from "./dmTaint";
import { CONNECTION_TIMEOUT_MESSAGE } from "./ledgerLimits";
import { CONNECTION_EXECUTE_TOOL_NAME, TOOL_TIMEOUT, withActionLedger } from "./ledgerTools";
import { CIRCLE_AGENT_ACTION_STORE, circleAgentSourceKey, claimTurn } from "./turnState";

const TEST_TIMEOUT = { timeout: 60_000 };

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const INSERT_TOOL_NAME = "integration_insert_polls_poll";

const ACTION_TOOL_NAME = "integration_action_polls_close";

const GATED_TOOL_NAMES = [...DM_TAINTED_TOOL_NAMES, INSERT_TOOL_NAME, ACTION_TOOL_NAME];

const OPEN_TOOL_NAMES = ["Reply", "React", "StayQuiet", "SearchReintersect", "ReadCircleChat"];

const READ_SLUG = "LINEAR_LIST_ISSUES";

const WRITE_SLUG = "LINEAR_CREATE_ISSUE";

const WITH_FABIA: DirectMessagePair = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID];

const WITH_OUTSIDER: DirectMessagePair = [BRUNO_MEMBER_ID, BRUNO_RE_MEMBER_ID];

const catalogRef = (slug: string): ConnectedToolRef => ({
  source: "composio",
  slug,
  toolkit: "linear",
  version: "20260101_00",
  readOnly: slug === READ_SLUG,
  destructive: false,
  noAuth: false,
  inputSchema: {},
});

const CatalogStub = Layer.succeed(ConnectedToolExecuteCatalog, {
  resolve: (slug) => Effect.succeed(catalogRef(slug)),
  suggest: () => Effect.succeed([]),
  removeTool: () => Effect.void,
  updateToolVersion: () => Effect.void,
  recordConnectionFailure: () => Effect.void,
});

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), CatalogStub);

const connectionInput = (slug: string) => ({ tools: [{ tool_slug: slug, arguments: {} }] });

const claimDmTurn = claimTurn({
  sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "dm-taint-reply" }),
  organizationId: REINTERSECT_ORG_ID,
  postId: testPostId(0),
  sourceReplyId: "dm-taint-reply",
  threadRootId: null,
  triggeredByMemberId: BRUNO_MEMBER_ID,
  trigger: "explicit",
});

const askerRefusal = Effect.gen(function* () {
  const db = yield* PrismaService;

  const asker = yield* db.member.findUniqueOrThrow({
    where: { id: BRUNO_MEMBER_ID },
    select: { user: { select: { firstName: true, lastName: true, name: true } } },
  });

  return dmTaintRefusal(userDisplayName(asker.user));
});

const gatedLedger = Effect.fn("test.gatedLedger")(function* (turnId: string) {
  const executes = Record.fromEntries(
    Array.map(
      [...GATED_TOOL_NAMES, ...OPEN_TOOL_NAMES, CONNECTION_EXECUTE_TOOL_NAME],
      (name) => [name, vi.fn(async (_input: unknown) => ({ ok: true }))] as const,
    ),
  );
  const taint = yield* makeDmTaintGate({
    turnId,
    circleId: ALL_HANDS_TEAM_ID,
    askerMemberId: BRUNO_MEMBER_ID,
    toolNames: [INSERT_TOOL_NAME, ACTION_TOOL_NAME],
  });
  const tools = yield* withActionLedger({
    turnId,
    actor: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, personalConnections: true },
    tools: Record.map(executes, (execute) =>
      tool({ inputSchema: jsonSchema({ type: "object" }), execute }),
    ),
    onLimitReached: Effect.void,
    onSlowCall: () => Effect.succeed(false),
    store: CIRCLE_AGENT_ACTION_STORE,
    taint,
  });

  return { tools, executes };
});

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

const readDms = (turnId: string, pairs: ReadonlyArray<DirectMessagePair>) =>
  recordDmReads({ turnId, toolName: "ReadMyDirectMessages", pairs });

describe("the direct message taint gate", () => {
  it.effect(
    "refuses every gated tool after a read of a conversation with someone outside the circle",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const refusal = yield* askerRefusal;
        const { tools, executes } = yield* gatedLedger(turn.id);

        yield* readDms(turn.id, [WITH_FABIA, WITH_OUTSIDER]);

        const refused = yield* Effect.forEach(GATED_TOOL_NAMES, (name) =>
          Effect.map(Effect.flip(callTool(tools[name], {})), (error) => ({
            name,
            refused: error.includes(refusal),
          })),
        );

        expect(refused).toStrictEqual(
          Array.map(GATED_TOOL_NAMES, (name) => ({ name, refused: true })),
        );
        expect(
          Array.filter(GATED_TOOL_NAMES, (name) => (executes[name]?.mock.calls.length ?? 0) > 0),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a connection write but still runs a connection read once the turn is tainted",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const refusal = yield* askerRefusal;
        const { tools, executes } = yield* gatedLedger(turn.id);
        const connections = tools[CONNECTION_EXECUTE_TOOL_NAME];

        yield* readDms(turn.id, [WITH_OUTSIDER]);

        const writeError = yield* Effect.flip(callTool(connections, connectionInput(WRITE_SLUG)));

        yield* callTool(connections, connectionInput(READ_SLUG));

        expect(writeError).toContain(refusal);
        expect(executes[CONNECTION_EXECUTE_TOOL_NAME]?.mock.calls).toStrictEqual([
          [connectionInput(READ_SLUG), expect.anything()],
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "still replies, reacts, stays quiet and reads once the turn is tainted",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const { tools, executes } = yield* gatedLedger(turn.id);

        yield* readDms(turn.id, [WITH_OUTSIDER]);
        yield* Effect.forEach(OPEN_TOOL_NAMES, (name) => callTool(tools[name], {}));

        expect(
          Array.filter(OPEN_TOOL_NAMES, (name) => executes[name]?.mock.calls.length === 1),
        ).toStrictEqual(OPEN_TOOL_NAMES);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "runs every gated tool after reading only conversations with joined members",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const { tools, executes } = yield* gatedLedger(turn.id);

        yield* readDms(turn.id, [WITH_FABIA]);
        yield* Effect.forEach(GATED_TOOL_NAMES, (name) => callTool(tools[name], {}));
        yield* callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], connectionInput(WRITE_SLUG));

        expect(
          Array.filter(
            [...GATED_TOOL_NAMES, CONNECTION_EXECUTE_TOOL_NAME],
            (name) => executes[name]?.mock.calls.length !== 1,
          ),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "checks when a gated tool is called, so a later outside read still taints the turn",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const refusal = yield* askerRefusal;
        const { tools, executes } = yield* gatedLedger(turn.id);

        yield* callTool(tools.PinToCircle, {});
        yield* readDms(turn.id, [WITH_OUTSIDER]);

        const error = yield* Effect.flip(callTool(tools.PinToCircle, {}));

        expect(error).toContain(refusal);
        expect(executes.PinToCircle?.mock.calls).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps a slow connection read out of a run once the turn is tainted",
    () =>
      Effect.gen(function* () {
        const turn = yield* claimDmTurn;
        const invoked = yield* Deferred.make<void>();
        const onSlowCall = vi.fn(() => Effect.succeed(true));
        const taint = yield* makeDmTaintGate({
          turnId: turn.id,
          circleId: ALL_HANDS_TEAM_ID,
          askerMemberId: BRUNO_MEMBER_ID,
          toolNames: [],
        });
        const tools = yield* withActionLedger({
          turnId: turn.id,
          actor: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            personalConnections: true,
          },
          tools: {
            [CONNECTION_EXECUTE_TOOL_NAME]: tool({
              inputSchema: jsonSchema({ type: "object" }),
              execute: () => {
                Deferred.unsafeDone(invoked, Exit.void);

                return new Promise<unknown>(() => undefined);
              },
            }),
          },
          onLimitReached: Effect.void,
          onSlowCall,
          store: CIRCLE_AGENT_ACTION_STORE,
          taint,
        });

        yield* readDms(turn.id, [WITH_OUTSIDER]);

        const fiber = yield* Effect.fork(
          callTool(tools[CONNECTION_EXECUTE_TOOL_NAME], connectionInput(READ_SLUG)),
        );

        yield* Deferred.await(invoked);
        yield* Effect.yieldNow();
        yield* TestClock.adjust(Duration.sum(TOOL_TIMEOUT, Duration.seconds(1)));

        expect(yield* Fiber.join(fiber)).toMatchObject({
          successful: false,
          error: CONNECTION_TIMEOUT_MESSAGE,
        });
        expect(onSlowCall).not.toHaveBeenCalled();
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
