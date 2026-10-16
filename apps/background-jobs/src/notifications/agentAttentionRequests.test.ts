import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  Composio,
  putMcpInputRequest,
  RedisClientService,
  resolveMcpInputRequest,
} from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, TestClock } from "effect";
import { describePendingTool } from "#notifications/agentAttention";
import {
  loadPendingApprovalAttention,
  loadPendingInputAttention,
} from "#notifications/agentAttentionRequests";

const CONVERSATION_ID = "attention-request-chat";

const NOW = 5_000_000;

const UnreachedDescribeLayer = Layer.mergeAll(
  Layer.succeed(PrismaService, {} as never),
  Layer.succeed(Composio, {} as never),
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(RedisClientService, {} as never),
);

const makeRedis = Effect.gen(function* () {
  const store = yield* Ref.make(new Map<string, string>());

  return Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.map(Ref.get(store), (values) => values.get(key) ?? null),
    set: (key: string, value: string) =>
      Ref.update(store, (values) => new Map(values).set(key, value)).pipe(Effect.as(true)),
    setIfAbsent: (key: string, value: string) =>
      Ref.modify(store, (values) =>
        values.has(key) ? [false, values] : [true, new Map(values).set(key, value)],
      ),
  } as never);
});

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Ship the release",
    },
  });
});

const seedApproval = (id: string, expiresAt: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.agentToolApproval.create({
      data: {
        id,
        conversationId: CONVERSATION_ID,
        toolCallId: `call-${id}`,
        memberId: BRUNO_MEMBER_ID,
        toolName: "CloseTicket",
        argumentsDigest: "digest",
        expiresAt: new Date(expiresAt),
      },
    });
  });

const seedInput = (requestId: string) =>
  putMcpInputRequest({
    requestId,
    memberId: BRUNO_MEMBER_ID,
    organizationId: REINTERSECT_ORG_ID,
    conversationId: CONVERSATION_ID,
    toolCallId: "call-input",
    connectorId: "connector-missing",
    requests: [{ key: "details", method: "elicitation/create", mode: "form" }],
    createdAt: NOW,
    expiresAt: NOW + 60_000,
  });

describe("attention for a waiting approval", () => {
  it.effect("names the turn member while the approval is still waiting", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConversation;
      yield* seedApproval("approval-waiting", NOW + 60_000);
      yield* seedApproval("approval-late", NOW - 1);

      const waiting = yield* loadPendingApprovalAttention(CONVERSATION_ID, "approval-waiting");
      const late = yield* loadPendingApprovalAttention(CONVERSATION_ID, "approval-late");

      expect(waiting).toEqual(
        Option.some({
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Ship the release",
          part: { type: "approval", appName: "an app" },
        }),
      );
      expect(late).toEqual(Option.none());

      yield* db.agentToolApproval.update({
        where: { id: "approval-waiting" },
        data: { status: "Approved", decidedAt: new Date(NOW) },
      });

      expect(yield* loadPendingApprovalAttention(CONVERSATION_ID, "approval-waiting")).toEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("attention for a connector asking for input", () => {
  it.effect("stays quiet once the member has answered", () =>
    Effect.gen(function* () {
      const redis = yield* makeRedis;

      yield* Effect.gen(function* () {
        yield* seedConversation;
        yield* seedInput("input-1");

        expect(yield* loadPendingInputAttention(CONVERSATION_ID, "input-1")).toEqual(
          Option.some({
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Ship the release",
            part: { type: "input", connectorName: "an app" },
          }),
        );
        expect(yield* loadPendingInputAttention("another-chat", "input-1")).toEqual(Option.none());

        yield* resolveMcpInputRequest("input-1", { _tag: "Declined" });

        expect(yield* loadPendingInputAttention(CONVERSATION_ID, "input-1")).toEqual(Option.none());
      }).pipe(Effect.provide(redis));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("describePendingTool", () => {
  it.effect("asks for approval and names the app", () =>
    Effect.gen(function* () {
      expect(
        yield* describePendingTool({ type: "approval", appName: "Acme Deploys" }, "Your"),
      ).toEqual({
        reason: "approval",
        subject: "Your agent needs your approval.",
        body: "It wants to use Acme Deploys. Open the conversation to approve or deny it.",
      });
    }).pipe(Effect.provide(UnreachedDescribeLayer)),
  );

  it.effect("says which connector is asking for input", () =>
    Effect.gen(function* () {
      expect(
        yield* describePendingTool({ type: "input", connectorName: "Linear" }, "Your"),
      ).toEqual({
        reason: "input",
        subject: "Your agent needs your input.",
        body: "Linear is asking for a few details. Open the conversation to answer.",
      });
    }).pipe(Effect.provide(UnreachedDescribeLayer)),
  );
});
