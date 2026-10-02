import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Option, TestClock } from "effect";
import {
  circleAgentSourceKey,
  claimTurn,
  completeTurn,
  hasNewerTurnInThread,
  listActions,
  markActing,
  persistPlan,
  readTurnState,
  recordActionFinished,
  recordActionStarted,
} from "./turnState";

const TEST_TIMEOUT = { timeout: 30_000 };

const testLayer = createAllDbsLayer({ seed: true });

interface ClaimOptions {
  readonly replyId: string;
  readonly postId?: string;
  readonly threadRootId?: string | null;
}

const claim = ({ replyId, postId = testPostId(0), threadRootId = null }: ClaimOptions) =>
  claimTurn({
    sourceKey: circleAgentSourceKey({ kind: "reply", replyId }),
    organizationId: REINTERSECT_ORG_ID,
    postId,
    sourceReplyId: replyId,
    threadRootId,
    triggeredByMemberId: BRUNO_MEMBER_ID,
    trigger: "explicit",
  });

const turnStatus = Effect.fn("test.turnStatus")(function* (turnId: string) {
  const db = yield* PrismaService;

  const turn = yield* db.circleAgentTurn.findUniqueOrThrow({ where: { id: turnId } });

  return turn.status;
});

const startAction = (turnId: string, effect: "read" | "write") =>
  recordActionStarted({
    turnId,
    kind: "connection",
    effect,
    toolkit: "linear",
    toolName: effect === "write" ? "LINEAR_CREATE_ISSUE" : "LINEAR_LIST_ISSUES",
  });

const allocatedIds = (turn: Effect.Effect.Success<ReturnType<typeof claimTurn>>) => ({
  agentReplyId: turn.agentReplyId,
  runConversationId: turn.runConversationId,
  chatConversationId: turn.chatConversationId,
  decisionRunId: turn.decisionRunId,
  resultDecisionId: turn.resultDecisionId,
});

describe("circleAgentSourceKey", () => {
  it("formats post and reply sources", () => {
    expect(circleAgentSourceKey({ kind: "post", postId: "post-1" })).toBe(
      "circle-agent-post-post-1",
    );
    expect(circleAgentSourceKey({ kind: "reply", replyId: "reply-1" })).toBe(
      "circle-agent-reply-reply-1",
    );
  });
});

describe("claimTurn", () => {
  it.effect(
    "returns the same allocated ids on a second delivery and counts the attempt",
    () =>
      Effect.gen(function* () {
        const first = yield* claim({ replyId: "reply-a" });
        const second = yield* claim({ replyId: "reply-a" });

        expect(first.attempts).toBe(0);
        expect(second.attempts).toBe(1);
        expect(second.id).toBe(first.id);
        expect(allocatedIds(second)).toEqual(allocatedIds(first));
        expect(new Set(Object.values(allocatedIds(first))).size).toBe(5);
        expect(first.triggeredByMember.userId).toEqual(expect.any(String));
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "gives concurrent deliveries of one source a single turn",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const claims = yield* Effect.all(
          Array.makeBy(3, () => claim({ replyId: "reply-race" })),
          { concurrency: "unbounded" },
        );
        const turns = yield* db.circleAgentTurn.findMany({
          where: { sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "reply-race" }) },
        });

        expect(turns).toHaveLength(1);
        expect(turns[0]?.attempts).toBe(2);
        expect(new Set(claims.map((turn) => turn.agentReplyId)).size).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "allocates different ids for different sources",
    () =>
      Effect.gen(function* () {
        const first = yield* claim({ replyId: "reply-a" });
        const second = yield* claim({ replyId: "reply-b" });

        expect(second.id).not.toBe(first.id);
        expect(second.agentReplyId).not.toBe(first.agentReplyId);
        expect(second.runConversationId).not.toBe(first.runConversationId);
        expect(second.chatConversationId).not.toBe(first.chatConversationId);
        expect(second.decisionRunId).not.toBe(first.decisionRunId);
        expect(second.resultDecisionId).not.toBe(first.resultDecisionId);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("markActing", () => {
  it.effect(
    "moves a pending turn once and never reopens a completed turn",
    () =>
      Effect.gen(function* () {
        const acting = yield* claim({ replyId: "reply-a" });
        const completed = yield* claim({ replyId: "reply-b" });

        expect(yield* markActing(acting.id)).toBe(true);
        expect(yield* markActing(acting.id)).toBe(false);
        expect(yield* turnStatus(acting.id)).toBe("acting");

        yield* completeTurn({ turnId: completed.id, outcome: "answer" });

        expect(yield* markActing(completed.id)).toBe(false);
        expect(yield* turnStatus(completed.id)).toBe("completed");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "lets exactly one of several concurrent calls win",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim({ replyId: "reply-a" });

        const results = yield* Effect.all(
          Array.makeBy(4, () => markActing(turn.id)),
          { concurrency: "unbounded" },
        );

        expect(results.filter(Boolean)).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("recordActionStarted", () => {
  it.effect(
    "moves the turn to acting for a write and leaves it pending for a read",
    () =>
      Effect.gen(function* () {
        const reading = yield* claim({ replyId: "reply-a" });
        const writing = yield* claim({ replyId: "reply-b" });

        yield* startAction(reading.id, "read");
        yield* startAction(writing.id, "write");

        expect(yield* turnStatus(reading.id)).toBe("pending");
        expect(yield* turnStatus(writing.id)).toBe("acting");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "records a write against a completed turn without reopening it",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim({ replyId: "reply-a" });

        yield* completeTurn({ turnId: turn.id, outcome: "answer" });
        yield* startAction(turn.id, "write");

        expect(yield* turnStatus(turn.id)).toBe("completed");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("recordActionFinished and listActions", () => {
  it.effect(
    "distinguishes started, succeeded and failed actions in creation order",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim({ replyId: "reply-a" });

        const succeeded = yield* startAction(turn.id, "write");
        yield* TestClock.adjust("1 second");
        const failed = yield* startAction(turn.id, "read");
        yield* TestClock.adjust("1 second");
        const unfinished = yield* startAction(turn.id, "write");
        yield* TestClock.adjust("1 second");

        const finishedSucceeded = yield* recordActionFinished({
          actionId: succeeded,
          status: "succeeded",
          targetUrl: Option.some("https://linear.app/acme/issue/ENG-1"),
          targetRef: Option.some("ENG-1"),
          failureCategory: Option.none(),
        });
        const finishedFailed = yield* recordActionFinished({
          actionId: failed,
          status: "failed",
          targetUrl: Option.none(),
          targetRef: Option.none(),
          failureCategory: Option.some("no_permission"),
        });
        const finishedTwice = yield* recordActionFinished({
          actionId: failed,
          status: "succeeded",
          targetUrl: Option.none(),
          targetRef: Option.none(),
          failureCategory: Option.none(),
        });
        const actions = yield* listActions(turn.id);

        expect([finishedSucceeded, finishedFailed, finishedTwice]).toEqual([true, true, false]);
        expect(actions.map((action) => action.id)).toEqual([succeeded, failed, unfinished]);
        expect(actions.map((action) => action.status)).toEqual(["succeeded", "failed", "started"]);
        expect(actions[0]).toMatchObject({
          effect: "write",
          toolkit: Option.some("linear"),
          targetUrl: Option.some("https://linear.app/acme/issue/ENG-1"),
          targetRef: Option.some("ENG-1"),
          failureCategory: Option.none(),
        });
        expect(Option.map(actions[0]?.completedAt ?? Option.none(), (at) => at.getTime())).toEqual(
          Option.some(3000),
        );
        expect(actions[1]).toMatchObject({
          effect: "read",
          targetUrl: Option.none(),
          targetRef: Option.none(),
          failureCategory: Option.some("no_permission"),
        });
        expect(actions[2]).toMatchObject({
          targetUrl: Option.none(),
          failureCategory: Option.none(),
          completedAt: Option.none(),
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("completeTurn", () => {
  it.effect(
    "completes from pending or acting and is a no-op the second time",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const pending = yield* claim({ replyId: "reply-a" });
        const acting = yield* claim({ replyId: "reply-b" });

        yield* markActing(acting.id);

        expect(yield* completeTurn({ turnId: pending.id, outcome: "quiet" })).toBe(true);
        expect(yield* completeTurn({ turnId: acting.id, outcome: "report" })).toBe(true);
        expect(yield* completeTurn({ turnId: acting.id, outcome: "failed" })).toBe(false);

        const turns = yield* db.circleAgentTurn.findMany({
          where: { id: { in: [pending.id, acting.id] } },
          orderBy: { sourceKey: "asc" },
        });

        expect(turns.map(({ status, outcome }) => ({ status, outcome }))).toEqual([
          { status: "completed", outcome: "quiet" },
          { status: "completed", outcome: "report" },
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("hasNewerTurnInThread", () => {
  it.effect(
    "finds only later turns in the same conversation and thread",
    () =>
      Effect.gen(function* () {
        const olderInThread = yield* claim({ replyId: "reply-1", threadRootId: "root-a" });
        yield* TestClock.adjust("1 second");
        const topLevel = yield* claim({ replyId: "reply-2" });
        yield* TestClock.adjust("1 second");
        const latestInThread = yield* claim({ replyId: "reply-3", threadRootId: "root-a" });
        yield* TestClock.adjust("1 second");
        yield* claim({ replyId: "reply-4", threadRootId: "root-b" });
        yield* claim({ replyId: "reply-5", postId: testPostId(1) });

        const newer = (turn: typeof olderInThread) =>
          hasNewerTurnInThread({
            turnId: turn.id,
            postId: turn.postId,
            threadRootId: turn.threadRootId,
            triggeredByMemberId: turn.triggeredByMemberId,
            createdAt: turn.createdAt,
          });

        expect(yield* newer(olderInThread)).toBe(true);
        expect(yield* newer(latestInThread)).toBe(false);
        expect(yield* newer(topLevel)).toBe(false);

        yield* claim({ replyId: "reply-6" });

        expect(yield* newer(topLevel)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("hasNewerTurnInThread across members", () => {
  it.effect(
    "ignores a newer turn in the same thread triggered by another member",
    () =>
      Effect.gen(function* () {
        const older = yield* claim({ replyId: "reply-1", threadRootId: "root-a" });
        yield* TestClock.adjust("1 second");
        yield* claimTurn({
          sourceKey: circleAgentSourceKey({ kind: "reply", replyId: "reply-2" }),
          organizationId: REINTERSECT_ORG_ID,
          postId: testPostId(0),
          sourceReplyId: "reply-2",
          threadRootId: "root-a",
          triggeredByMemberId: AUSTIN_MEMBER_ID,
          trigger: "implicit",
        });

        const newer = yield* hasNewerTurnInThread({
          turnId: older.id,
          postId: older.postId,
          threadRootId: older.threadRootId,
          triggeredByMemberId: older.triggeredByMemberId,
          createdAt: older.createdAt,
        });

        expect(newer).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

describe("persistPlan", () => {
  it.effect(
    "stores the plan and marks the turn acting from pending or acting",
    () =>
      Effect.gen(function* () {
        const pending = yield* claim({ replyId: "reply-a" });
        const acting = yield* claim({ replyId: "reply-b" });

        yield* markActing(acting.id);

        expect(yield* persistPlan({ turnId: pending.id, plan: { kind: "decision" } })).toBe(true);
        expect(
          yield* persistPlan({ turnId: acting.id, plan: { kind: "answer", message: "Done." } }),
        ).toBe(true);
        expect(yield* readTurnState(pending.id)).toEqual(
          Option.some({ status: "acting", plan: Option.some({ kind: "decision" }) }),
        );
        expect(yield* readTurnState(acting.id)).toEqual(
          Option.some({
            status: "acting",
            plan: Option.some({ kind: "answer", message: "Done." }),
          }),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "stores a staged call with its ids so a replay schedules the same call",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim({ replyId: "reply-call" });
        const plan = {
          kind: "call" as const,
          message: "Booked Wednesday at 15:00 Irish time with Theo.",
          call: {
            callId: "call-staged",
            title: null,
            scheduledFor: Date.parse("2026-09-30T14:00:00.000Z"),
            durationMinutes: 30,
            timeZone: "Europe/Dublin",
            invitees: [{ participantId: "participant-staged", memberId: "member-theo" }],
            inviteEmails: ["lena@northwind.example"],
          },
        };

        expect(yield* persistPlan({ turnId: turn.id, plan })).toBe(true);
        expect(yield* readTurnState(turn.id)).toEqual(
          Option.some({ status: "acting", plan: Option.some(plan) }),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "round-trips reaction, chat, pointer and named-agent run plans",
    () =>
      Effect.gen(function* () {
        const plans = [
          { kind: "react", key: "custom:emoji-1" },
          { kind: "chat", message: "The rollout ships Friday.", origin: "converted" },
          { kind: "pointer", chatId: "chat-1" },
          { kind: "run", acknowledgement: "Starting.", brief: "Add backoff.", agent: "codex" },
        ] as const;

        const states = yield* Effect.forEach(plans, (plan, index) =>
          claim({ replyId: `reply-plan-${index}` }).pipe(
            Effect.tap((turn) => persistPlan({ turnId: turn.id, plan })),
            Effect.flatMap((turn) => readTurnState(turn.id)),
          ),
        );

        expect(states).toEqual(
          Array.map(plans, (plan) => Option.some({ status: "acting", plan: Option.some(plan) })),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never moves a completed turn back to acting",
    () =>
      Effect.gen(function* () {
        const turn = yield* claim({ replyId: "reply-a" });

        yield* completeTurn({ turnId: turn.id, outcome: "quiet" });

        expect(yield* persistPlan({ turnId: turn.id, plan: { kind: "decision" } })).toBe(false);
        expect(yield* readTurnState(turn.id)).toEqual(
          Option.some({ status: "completed", plan: Option.none() }),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads a run plan stored without an agent as a Reintersect run",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const turn = yield* claim({ replyId: "reply-run" });

        yield* db.circleAgentTurn.update({
          where: { id: turn.id },
          data: {
            plan: { kind: "run", acknowledgement: "Starting.", brief: "Draft it." },
            status: "acting",
          },
        });

        expect(yield* readTurnState(turn.id)).toEqual(
          Option.some({
            status: "acting",
            plan: Option.some({
              kind: "run",
              acknowledgement: "Starting.",
              brief: "Draft it.",
              agent: "reintersect",
            }),
          }),
        );
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "treats an undecodable stored plan as a defect",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const turn = yield* claim({ replyId: "reply-a" });

        yield* db.circleAgentTurn.update({
          where: { id: turn.id },
          data: { plan: { kind: "unknown" }, status: "acting" },
        });

        const exit = yield* readTurnState(turn.id).pipe(Effect.exit);

        expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});
