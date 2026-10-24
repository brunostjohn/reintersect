import type {
  CircleAgentActionEffect,
  CircleAgentActionKind,
  CircleAgentOutcome,
  CircleAgentTrigger,
} from "@reintersect/database/generatedClient";
import type { CircleAgentRequester } from "./contextTypes";
import { createId } from "@paralleldrive/cuid2";
import { ConversationType, type Prisma, PrismaService } from "@reintersect/database";
import { ConversationTypeSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { StagedCallSchema } from "./callTypes";
import { CIRCLE_AGENT_THREAD_WAIT_LIMIT, CIRCLE_AGENT_THREAD_WAITER_LIVENESS } from "./threadLock";
import {
  CircleAgentFailureCategory,
  type CircleAgentFinishedActionStatus,
  type CircleAgentSource,
  CommittedStartedActionId,
} from "./turnTypes";

export const circleAgentSourceKey = (source: CircleAgentSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ postId }) => `circle-agent-post-${postId}`,
      reply: ({ replyId }) => `circle-agent-reply-${replyId}`,
    }),
  );

export interface ClaimTurnOptions {
  readonly sourceKey: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly sourceReplyId: string | null;
  readonly threadRootId: string | null;
  readonly triggeredByMemberId: string;
  readonly trigger: CircleAgentTrigger;
  readonly origin?: Prisma.InputJsonValue;
}

export const claimTurn = Effect.fn("circleAgent.claimTurn")(function* (options: ClaimTurnOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.annotateCurrentSpan({ "circle_agent.post_id": options.postId });

  const { triggeredByMember, ...turn } = yield* db.circleAgentTurn.upsert({
    where: { sourceKey: options.sourceKey },
    create: {
      ...options,
      agentReplyId: createId(),
      runConversationId: createId(),
      chatConversationId: createId(),
      decisionRunId: createId(),
      resultDecisionId: createId(),
      createdAt: new Date(now),
      updatedAt: new Date(now),
    },
    update: { attempts: { increment: 1 }, updatedAt: new Date(now) },
    include: { triggeredByMember: { select: { userId: true } } },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turn.id,
    "circle_agent.attempts": turn.attempts,
  });

  return {
    ...turn,
    postId: options.postId,
    requester: Option.map(
      Option.fromNullable(triggeredByMember),
      ({ userId }): CircleAgentRequester => ({ memberId: options.triggeredByMemberId, userId }),
    ),
  };
});

export const markActing = Effect.fn("circleAgent.markActing")(function* (turnId: string) {
  const db = yield* PrismaService;

  const { count } = yield* db.circleAgentTurn.updateMany({
    where: { id: turnId, status: "pending" },
    data: { status: "acting" },
  });

  return count === 1;
});

interface RecordActionStartedOptions {
  readonly turnId: string;
  readonly kind: CircleAgentActionKind;
  readonly effect: CircleAgentActionEffect;
  readonly toolkit: string | null;
  readonly toolName: string;
  readonly participantMemberIds?: ReadonlyArray<string>;
}

export const recordActionStarted = Effect.fn("circleAgent.recordActionStarted")(function* (
  options: RecordActionStartedOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const action = yield* db.$transaction(
    Effect.gen(function* () {
      const created = yield* db.circleAgentAction.create({
        data: {
          ...options,
          participantMemberIds: [...(options.participantMemberIds ?? [])],
          status: "started",
          createdAt: new Date(now),
        },
        select: { id: true },
      });

      yield* Effect.when(markActing(options.turnId), () => options.effect === "write");

      return created;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": options.turnId,
    "circle_agent.action_id": action.id,
    "circle_agent.action_effect": options.effect,
  });

  return CommittedStartedActionId(action.id);
});

interface RecordActionFinishedOptions {
  readonly actionId: CommittedStartedActionId;
  readonly status: CircleAgentFinishedActionStatus;
  readonly targetUrl: Option.Option<string>;
  readonly targetRef: Option.Option<string>;
  readonly failureCategory: Option.Option<CircleAgentFailureCategory>;
}

export const recordActionFinished = Effect.fn("circleAgent.recordActionFinished")(function* (
  options: RecordActionFinishedOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const { count } = yield* db.circleAgentAction.updateMany({
    where: { id: options.actionId, status: "started" },
    data: {
      status: options.status,
      targetUrl: Option.getOrNull(options.targetUrl),
      targetRef: Option.getOrNull(options.targetRef),
      failureCategory: Option.getOrNull(options.failureCategory),
      completedAt: new Date(now),
    },
  });

  return count === 1;
});

export const listActions = Effect.fn("circleAgent.listActions")(function* (turnId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.circleAgentAction.findMany({
    where: { turnId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  return Array.map(rows, (row) => ({
    id: row.id,
    kind: row.kind,
    effect: row.effect,
    toolkit: Option.fromNullable(row.toolkit),
    toolName: row.toolName,
    status: row.status,
    targetUrl: Option.fromNullable(row.targetUrl),
    targetRef: Option.fromNullable(row.targetRef),
    failureCategory: Option.fromNullable(row.failureCategory).pipe(
      Option.flatMap(Schema.decodeUnknownOption(CircleAgentFailureCategory)),
    ),
    createdAt: row.createdAt,
    completedAt: Option.fromNullable(row.completedAt),
  }));
});

export const CIRCLE_AGENT_ACTION_STORE = { listActions, recordActionStarted, recordActionFinished };

export const CircleAgentPlanSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("answer"), message: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("run"),
    acknowledgement: Schema.String,
    brief: Schema.String,
    agent: Schema.optionalWith(ConversationTypeSchema, {
      default: () => ConversationType.reintersect,
    }),
  }),
  Schema.Struct({ kind: Schema.Literal("decision") }),
  Schema.Struct({ kind: Schema.Literal("react"), key: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("chat"),
    message: Schema.String,
    origin: Schema.Literal("requested", "converted"),
  }),
  Schema.Struct({ kind: Schema.Literal("pointer"), chatId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("call"), message: Schema.String, call: StagedCallSchema }),
  Schema.Struct({ kind: Schema.Literal("open"), title: Schema.String, opener: Schema.String }),
);

export type CircleAgentPlan = typeof CircleAgentPlanSchema.Type;

interface PersistPlanOptions {
  readonly turnId: string;
  readonly plan: CircleAgentPlan;
}

export const persistPlan = Effect.fn("circleAgent.persistPlan")(function* ({
  turnId,
  plan,
}: PersistPlanOptions) {
  const db = yield* PrismaService;

  const encoded = yield* Schema.encode(CircleAgentPlanSchema)(plan).pipe(Effect.orDie);
  const { count } = yield* db.circleAgentTurn.updateMany({
    where: { id: turnId, status: { in: ["pending", "acting"] } },
    data: { plan: encoded, status: "acting" },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.plan": plan.kind,
    "circle_agent.plan_persisted": count === 1,
  });

  return count === 1;
});

export const readTurnState = Effect.fn("circleAgent.readTurnState")(function* (turnId: string) {
  const db = yield* PrismaService;

  const row = yield* db.circleAgentTurn.findUnique({
    where: { id: turnId },
    select: { status: true, plan: true },
  });

  return yield* Effect.transposeMapOption(Option.fromNullable(row), ({ status, plan }) =>
    Effect.transposeMapOption(Option.fromNullable(plan), (stored) =>
      Schema.decodeUnknown(CircleAgentPlanSchema)(stored).pipe(Effect.orDie),
    ).pipe(Effect.map((decoded) => ({ status, plan: decoded }))),
  );
});

interface CompleteTurnOptions {
  readonly turnId: string;
  readonly outcome: CircleAgentOutcome;
}

export const completeTurn = Effect.fn("circleAgent.completeTurn")(function* (
  options: CompleteTurnOptions,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const { count } = yield* db.circleAgentTurn.updateMany({
    where: { id: options.turnId, status: { in: ["pending", "acting"] } },
    data: { status: "completed", outcome: options.outcome, completedAt: new Date(now) },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": options.turnId,
    "circle_agent.outcome": options.outcome,
    "circle_agent.completed": count === 1,
  });

  return count === 1;
});

interface HasNewerTurnInThreadOptions {
  readonly turnId: string;
  readonly postId: string;
  readonly threadRootId: string | null;
  readonly requester: Option.Option<CircleAgentRequester>;
  readonly createdAt: Date;
}

export const hasNewerTurnInThread = Effect.fn("circleAgent.hasNewerTurnInThread")(function* (
  options: HasNewerTurnInThreadOptions,
) {
  const db = yield* PrismaService;

  const newer = yield* db.circleAgentTurn.findFirst({
    where: {
      id: { not: options.turnId },
      postId: options.postId,
      threadRootId: options.threadRootId,
      triggeredByMemberId: Option.match(options.requester, {
        onNone: () => ({ not: null }),
        onSome: ({ memberId }) => ({ equals: memberId }),
      }),
      createdAt: { gt: options.createdAt },
    },
    select: { id: true },
  });

  return Option.isSome(Option.fromNullable(newer));
});

interface HasEarlierWaitingTurnInThreadOptions {
  readonly turnId: string;
  readonly postId: string;
  readonly threadRootId: string | null;
  readonly createdAt: Date;
}

export const hasEarlierWaitingTurnInThread = Effect.fn("circleAgent.hasEarlierWaitingTurnInThread")(
  function* (options: HasEarlierWaitingTurnInThreadOptions) {
    const db = yield* PrismaService;

    const now = yield* Clock.currentTimeMillis;
    const earlier = yield* db.circleAgentTurn.findFirst({
      where: {
        id: { not: options.turnId },
        postId: options.postId,
        threadRootId: options.threadRootId,
        status: { in: ["pending", "acting"] },
        createdAt: {
          lt: options.createdAt,
          gte: new Date(now - Duration.toMillis(CIRCLE_AGENT_THREAD_WAIT_LIMIT)),
        },
        updatedAt: { gte: new Date(now - Duration.toMillis(CIRCLE_AGENT_THREAD_WAITER_LIVENESS)) },
      },
      select: { id: true },
    });

    yield* Effect.annotateCurrentSpan({
      "circle_agent.turn_id": options.turnId,
      "circle_agent.earlier_turn_waiting": earlier !== null,
    });

    return earlier !== null;
  },
);

export const findCheckBack = Effect.fn("circleAgent.findCheckBack")(function* (
  checkBackId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.circleAgentCheckBack.findUnique({
    where: { id: checkBackId },
    select: {
      organizationId: true,
      postId: true,
      threadRootId: true,
      requestedByMemberId: true,
      promiseReplyId: true,
      post: { select: { teamId: true } },
    },
  });

  return Option.map(Option.fromNullable(row), ({ post, ...checkBack }) => ({
    ...checkBack,
    circleId: post.teamId,
  }));
});
