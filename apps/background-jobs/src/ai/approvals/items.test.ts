import type { ToolApprovalSummary, ToolApprovalTurn, ToolItemGateEvent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Chunk,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Queue,
  Ref,
  Stream,
  SynchronizedRef,
  TestClock,
} from "effect";
import { toolArgumentsDigest } from "./digest";
import { gateToolItem } from "./items";

const CONVERSATION_ID = "item-approval-chat";

const TOOL_CALL_ID = "call-batch";

const TOOL_NAME = "mcp_linear__close_issue";

const CONNECTOR_ID = "connector-linear";

const TURN: ToolApprovalTurn = {
  conversationId: CONVERSATION_ID,
  user: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
  agentKind: "reintersect",
};

const SUMMARY: ToolApprovalSummary = {
  appName: "Linear",
  connectorId: CONNECTOR_ID,
  toolTitle: "close_issue",
  summary: "Close an issue",
  arguments: [{ label: "issue", value: "ENG-1" }],
  destructive: true,
};

const itemInput = (itemIndex: number) => ({
  tool_slug: TOOL_NAME,
  arguments: { issue: `ENG-${itemIndex}` },
});

const makeSignals = Effect.gen(function* () {
  const deferreds = yield* SynchronizedRef.make(new Map<string, Deferred.Deferred<void>>());

  const deferredFor = (id: string) =>
    SynchronizedRef.modifyEffect(deferreds, (known) =>
      Option.match(Option.fromNullable(known.get(id)), {
        onSome: (deferred) => Effect.succeed([deferred, known] as const),
        onNone: () =>
          Effect.map(
            Deferred.make<void>(),
            (deferred) => [deferred, new Map(known).set(id, deferred)] as const,
          ),
      }),
    );
  const redis = {
    oneShot: (id: string) => ({
      id,
      await: Effect.flatMap(deferredFor(id), Deferred.await),
      send: Effect.flatMap(deferredFor(id), (deferred) => Deferred.succeed(deferred, undefined)),
    }),
  };

  return {
    wake: (id: string) => redis.oneShot(id).send,
    layer: Layer.succeed(RedisClientService, redis as never),
  };
});

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: { id: CONVERSATION_ID, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID },
  });
  yield* db.mcpConnector.create({
    data: {
      id: CONNECTOR_ID,
      organizationId: REINTERSECT_ORG_ID,
      slug: "linear",
      name: "Linear",
      url: "https://mcp.linear.app/mcp",
      resource: "https://mcp.linear.app/mcp",
      registrationMode: "Cimd",
    },
  });
});

const startItem = (itemIndex: number, ran: Ref.Ref<ReadonlyArray<number>>) =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<ToolItemGateEvent<string>>();
    const fiber = yield* gateToolItem({
      turn: TURN,
      toolCallId: TOOL_CALL_ID,
      itemIndex,
      toolName: TOOL_NAME,
      input: itemInput(itemIndex),
      summary: SUMMARY,
      run: Stream.fromEffect(
        Ref.update(ran, (all) => [...all, itemIndex]).pipe(Effect.as(`closed ENG-${itemIndex}`)),
      ),
    }).pipe(
      Stream.runForEach((event) => Queue.offer(events, event)),
      Effect.fork,
    );

    return { events, fiber };
  });

const requestedId = (event: ToolItemGateEvent<string>) =>
  event._tag === "ApprovalRequested" ? event.approvalId : "";

const decide = Effect.fn("test.decideItem")(function* (
  itemIndex: number,
  status: "Approved" | "Denied",
) {
  const db = yield* PrismaService;

  yield* db.agentToolApproval.updateMany({
    where: { conversationId: CONVERSATION_ID, toolCallId: TOOL_CALL_ID, itemIndex },
    data: { status, decidedAt: new Date() },
  });
});

const drain = (events: Queue.Queue<ToolItemGateEvent<string>>) =>
  Queue.takeAll(events).pipe(Effect.map(Chunk.toReadonlyArray));

describe("per-item tool approvals", () => {
  it.effect("opens one approval per gated item and settles each on its own decision", () =>
    Effect.gen(function* () {
      const signals = yield* makeSignals;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;

        const ran = yield* Ref.make<ReadonlyArray<number>>([]);
        const approved = yield* startItem(0, ran);
        const denied = yield* startItem(1, ran);
        const approvedRequest = yield* Queue.take(approved.events);
        const deniedRequest = yield* Queue.take(denied.events);

        const rows = yield* db.agentToolApproval.findMany({
          where: { conversationId: CONVERSATION_ID, toolCallId: TOOL_CALL_ID },
          orderBy: { itemIndex: "asc" },
        });

        expect(rows).toMatchObject([
          {
            id: requestedId(approvedRequest),
            itemIndex: 0,
            toolName: TOOL_NAME,
            status: "Pending",
            argumentsDigest: toolArgumentsDigest(itemInput(0)),
          },
          {
            id: requestedId(deniedRequest),
            itemIndex: 1,
            status: "Pending",
            argumentsDigest: toolArgumentsDigest(itemInput(1)),
          },
        ]);
        expect(approvedRequest).toEqual({
          _tag: "ApprovalRequested",
          approvalId: rows[0]?.id,
          expiresAt: Duration.toMillis(Duration.minutes(15)),
          summary: SUMMARY,
        });

        yield* decide(0, "Approved");
        yield* decide(1, "Denied");
        yield* signals.wake(requestedId(approvedRequest));
        yield* signals.wake(requestedId(deniedRequest));
        yield* Fiber.join(approved.fiber);
        yield* Fiber.join(denied.fiber);

        expect(yield* drain(approved.events)).toEqual([
          { _tag: "Approved", approvalId: requestedId(approvedRequest) },
          { _tag: "Output", output: "closed ENG-0" },
        ]);
        expect(yield* drain(denied.events)).toEqual([
          {
            _tag: "ApprovalRefused",
            refusal: expect.objectContaining({
              status: "denied",
              approvalId: requestedId(deniedRequest),
            }),
          },
        ]);
        expect(yield* Ref.get(ran)).toEqual([0]);
      }).pipe(Effect.provide(signals.layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("expires an unanswered item while an approved one in the same call runs", () =>
    Effect.gen(function* () {
      const signals = yield* makeSignals;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;

        const ran = yield* Ref.make<ReadonlyArray<number>>([]);
        const approved = yield* startItem(0, ran);
        const unanswered = yield* startItem(1, ran);
        const approvedRequest = yield* Queue.take(approved.events);

        yield* Queue.take(unanswered.events);
        yield* decide(0, "Approved");
        yield* signals.wake(requestedId(approvedRequest));
        yield* Fiber.join(approved.fiber);
        yield* TestClock.adjust(Duration.minutes(16));
        yield* Fiber.join(unanswered.fiber);

        const expired = yield* db.agentToolApproval.findFirstOrThrow({
          where: { conversationId: CONVERSATION_ID, toolCallId: TOOL_CALL_ID, itemIndex: 1 },
        });

        expect(yield* drain(unanswered.events)).toEqual([
          { _tag: "ApprovalRefused", refusal: expect.objectContaining({ status: "expired" }) },
        ]);
        expect(expired.status).toBe("Expired");
        expect(yield* Ref.get(ran)).toEqual([0]);
      }).pipe(Effect.provide(signals.layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("never reruns an item already decided under the same tool call", () =>
    Effect.gen(function* () {
      const signals = yield* makeSignals;

      yield* Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation;
        yield* db.agentToolApproval.create({
          data: {
            conversationId: CONVERSATION_ID,
            toolCallId: TOOL_CALL_ID,
            itemIndex: 1,
            memberId: BRUNO_MEMBER_ID,
            toolName: TOOL_NAME,
            argumentsDigest: toolArgumentsDigest(itemInput(1)),
            status: "Approved",
            expiresAt: new Date(15 * 60 * 1000),
          },
        });

        const ran = yield* Ref.make<ReadonlyArray<number>>([]);
        const replayed = yield* startItem(1, ran);
        const fresh = yield* startItem(0, ran);

        yield* Fiber.join(replayed.fiber);

        expect(yield* drain(replayed.events)).toEqual([
          { _tag: "ApprovalRefused", refusal: expect.objectContaining({ status: "not-repeated" }) },
        ]);
        expect(yield* Queue.take(fresh.events)).toMatchObject({ _tag: "ApprovalRequested" });
        expect(yield* Ref.get(ran)).toEqual([]);

        yield* Fiber.interrupt(fresh.fiber);
      }).pipe(Effect.provide(signals.layer));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
