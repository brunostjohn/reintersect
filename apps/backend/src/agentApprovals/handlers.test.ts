import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Ref, TestClock } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { AgentToolApprovalNotApproverError, AgentToolApprovalNotFoundError } from "./errors";
import { AgentApprovalsRPCLive } from "./handlers";
import { AgentApprovalsRPC } from "./rpc";

const CONVERSATION_ID = "approval-rpc-chat";

const APPROVAL_ID = "approval-rpc-1";

const NOW = 1_000_000;

const approve = AgentApprovalsRPC.accessHandler("ApproveAgentToolCall").pipe(
  Effect.provide(AgentApprovalsRPCLive),
);

const deny = AgentApprovalsRPC.accessHandler("DenyAgentToolCall").pipe(
  Effect.provide(AgentApprovalsRPCLive),
);

const actingAs = (memberId: string, userId: string) =>
  Layer.succeed(CurrentOrgAndMember, {
    member: { id: memberId, userId, organizationId: REINTERSECT_ORG_ID, role: "member" },
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    user: { id: userId, email: `${memberId}@reintersect.test` },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
  } as never);

const BRUNO = actingAs(BRUNO_MEMBER_ID, BRUNO_USER_ID);

const AUSTIN = actingAs(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

const makeSignals = Effect.gen(function* () {
  const sent = yield* Ref.make<ReadonlyArray<string>>([]);
  const redis = {
    oneShot: (id: string) => ({
      id,
      await: Effect.never,
      send: Ref.update(sent, (ids) => [...ids, id]),
    }),
  };

  return { sent, layer: Layer.succeed(RedisClientService, redis as never) };
});

const seedApproval = Effect.fn("test.seedApproval")(function* (expiresAt: number) {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
  });
  yield* db.agentToolApproval.create({
    data: {
      id: APPROVAL_ID,
      conversationId: CONVERSATION_ID,
      toolCallId: "call-1",
      memberId: BRUNO_MEMBER_ID,
      toolName: "CloseTicket",
      argumentsDigest: "digest",
      expiresAt: new Date(expiresAt),
      createdAt: new Date(NOW - 5000),
    },
  });
});

const decisionEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter(({ event }) => event === "agent_tool_approval_decided");
});

const payload = { approvalId: APPROVAL_ID };

describe("AgentApprovalsRPC", () => {
  it.effect("records the turn owner's approval, captures it and wakes the waiting turn", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { sent, layer } = yield* makeSignals;

      yield* seedApproval(NOW + 60_000);

      const outcome = yield* approve.pipe(
        Effect.flatMap((handle) => handle(payload, Headers.empty)),
        Effect.provide(Layer.mergeAll(BRUNO, layer)),
      );
      const stored = yield* db.agentToolApproval.findUniqueOrThrow({ where: { id: APPROVAL_ID } });

      const settled = yield* db.activityRequestRecord.findFirst({
        where: { memberId: BRUNO_MEMBER_ID, requestIdentity: `approval:${APPROVAL_ID}` },
        select: { kind: true },
      });

      expect(outcome).toEqual({ approvalId: APPROVAL_ID, status: "Approved" });
      expect(stored.status).toBe("Approved");
      expect(stored.decidedAt?.getTime()).toBe(NOW);
      expect(settled).toEqual({ kind: "settled" });
      expect(yield* Ref.get(sent)).toEqual([APPROVAL_ID]);
      expect(yield* decisionEvents).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({
            approval_id: APPROVAL_ID,
            conversation_id: CONVERSATION_ID,
            tool_call_id: "call-1",
            decision: "approved",
            ended_by: "member",
            agent_kind: "claudeCode",
            wait_ms: 5000,
          }),
        }),
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("treats a second decision as a no-op that reports the first one", () =>
    Effect.gen(function* () {
      const { sent, layer } = yield* makeSignals;

      yield* seedApproval(NOW + 60_000);

      const first = yield* deny.pipe(
        Effect.flatMap((handle) => handle(payload, Headers.empty)),
        Effect.provide(Layer.mergeAll(BRUNO, layer)),
      );
      const second = yield* approve.pipe(
        Effect.flatMap((handle) => handle(payload, Headers.empty)),
        Effect.provide(Layer.mergeAll(BRUNO, layer)),
      );

      expect(first).toEqual({ approvalId: APPROVAL_ID, status: "Denied" });
      expect(second).toEqual({ approvalId: APPROVAL_ID, status: "Denied" });
      expect(yield* Ref.get(sent)).toEqual([APPROVAL_ID]);
      expect(yield* decisionEvents).toHaveLength(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("resolves racing approve and deny to exactly one decision", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { layer } = yield* makeSignals;

      yield* seedApproval(NOW + 60_000);

      const outcomes = yield* Effect.all(
        [
          approve.pipe(Effect.flatMap((handle) => handle(payload, Headers.empty))),
          deny.pipe(Effect.flatMap((handle) => handle(payload, Headers.empty))),
        ],
        { concurrency: "unbounded" },
      ).pipe(Effect.provide(Layer.mergeAll(BRUNO, layer)));
      const stored = yield* db.agentToolApproval.findUniqueOrThrow({ where: { id: APPROVAL_ID } });

      expect(outcomes[0]).toEqual(outcomes[1]);
      expect(outcomes[0].status).toBe(stored.status);
      expect(yield* decisionEvents).toHaveLength(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("resolves a decision after the deadline as expired", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeSignals;

      yield* seedApproval(NOW - 1);

      const outcome = yield* approve.pipe(
        Effect.flatMap((handle) => handle(payload, Headers.empty)),
        Effect.provide(Layer.mergeAll(BRUNO, layer)),
      );

      expect(outcome).toEqual({ approvalId: APPROVAL_ID, status: "Expired" });
      expect(yield* decisionEvents).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ decision: "expired", ended_by: "timeout" }),
        }),
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("only lets the member who started the turn decide", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { sent, layer } = yield* makeSignals;

      yield* seedApproval(NOW + 60_000);

      const exit = yield* approve.pipe(
        Effect.flatMap((handle) => handle(payload, Headers.empty)),
        Effect.provide(Layer.mergeAll(AUSTIN, layer)),
        Effect.exit,
      );
      const stored = yield* db.agentToolApproval.findUniqueOrThrow({ where: { id: APPROVAL_ID } });

      expect(exit).toStrictEqual(
        Exit.fail(new AgentToolApprovalNotApproverError({ approvalId: APPROVAL_ID })),
      );
      expect(stored.status).toBe("Pending");
      expect(yield* Ref.get(sent)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("reports an unknown approval as not found", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeSignals;

      const exit = yield* deny.pipe(
        Effect.flatMap((handle) => handle({ approvalId: "missing" }, Headers.empty)),
        Effect.provide(Layer.mergeAll(BRUNO, layer)),
        Effect.exit,
      );

      expect(exit).toStrictEqual(
        Exit.fail(new AgentToolApprovalNotFoundError({ approvalId: "missing" })),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
