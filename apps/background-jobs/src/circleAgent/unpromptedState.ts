import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type {
  CircleAgentUnpromptedTurnPayload,
  UnpromptedAnchor,
  UnpromptedOrigin,
} from "./unpromptedTypes";
import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CircleAgentOriginSchema } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Match, Option, Schema } from "effect";
import { CIRCLE_AGENT_THREAD_WAIT_LIMIT } from "./threadLock";
import { CircleAgentPlanSchema } from "./turnState";
import { unpromptedJobKey } from "./unpromptedTypes";

const DERIVED_ID_LENGTH = 24;

const derivedId = (seed: string) =>
  `c${createHash("sha256").update(seed).digest("hex").slice(0, DERIVED_ID_LENGTH)}`;

export const unpromptedTurnIds = (jobKey: string) => {
  const turnId = derivedId(`circle-agent-turn:${jobKey}`);

  return {
    turnId,
    messageId: derivedId(`${turnId}:message`),
    proactiveId: derivedId(`${turnId}:proactive`),
    plannedPostId: derivedId(`${turnId}:post`),
  };
};

export const unpromptedTrigger = (origin: UnpromptedOrigin) =>
  Match.value(origin).pipe(
    Match.tagsExhaustive({
      Proactive: (): CircleAgentTrigger => "proactive",
      Overlap: (): CircleAgentTrigger => "overlap",
      Routine: (): CircleAgentTrigger => "routine",
      Watch: (): CircleAgentTrigger => "watch",
    }),
  );

export const anchorPostIds = (anchor: UnpromptedAnchor) =>
  Match.value(anchor).pipe(
    Match.tagsExhaustive({
      Thread: ({ postId }) => [postId],
      NewMessage: () => [],
      Overlap: ({ homePostId, otherPostId }) => [homePostId, otherPostId],
    }),
  );

export const anchorMessageIdOf = (anchor: UnpromptedAnchor) =>
  Match.value(anchor).pipe(
    Match.tagsExhaustive({
      Thread: ({ anchorMessageId }) => anchorMessageId,
      NewMessage: () => Option.none<string>(),
      Overlap: () => Option.none<string>(),
    }),
  );

export const claimUnpromptedTurn = Effect.fn("circleAgent.claimUnpromptedTurn")(function* (
  payload: CircleAgentUnpromptedTurnPayload,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const sourceKey = unpromptedJobKey(payload);
  const ids = unpromptedTurnIds(sourceKey);
  const trigger = unpromptedTrigger(payload.origin);
  const origin = yield* Schema.encode(CircleAgentOriginSchema)(payload.origin).pipe(Effect.orDie);
  const turn = yield* db.circleAgentTurn.upsert({
    where: { sourceKey },
    create: {
      id: ids.turnId,
      sourceKey,
      organizationId: payload.organizationId,
      postId: Option.getOrNull(Array.head(anchorPostIds(payload.anchor))),
      teamId: payload.circleId,
      plannedPostId: ids.plannedPostId,
      sourceReplyId: Option.getOrNull(anchorMessageIdOf(payload.anchor)),
      threadRootId: null,
      triggeredByMemberId: null,
      connectionMemberId: Option.getOrNull(payload.connectionMemberId),
      trigger,
      origin,
      agentReplyId: ids.messageId,
      runConversationId: createId(),
      chatConversationId: createId(),
      decisionRunId: createId(),
      resultDecisionId: createId(),
      createdAt: new Date(now),
      updatedAt: new Date(now),
    },
    update: { attempts: { increment: 1 }, updatedAt: new Date(now) },
    select: { id: true, status: true, plan: true, attempts: true, createdAt: true },
  });
  const plan = yield* Effect.transposeMapOption(Option.fromNullable(turn.plan), (stored) =>
    Schema.decodeUnknown(CircleAgentPlanSchema)(stored).pipe(Effect.orDie),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turn.id,
    "circle_agent.trigger": trigger,
    "circle_agent.attempts": turn.attempts,
  });

  return {
    ...turn,
    plan,
    sourceKey,
    trigger,
    messageId: ids.messageId,
    proactiveId: ids.proactiveId,
    plannedPostId: ids.plannedPostId,
  };
});

export type UnpromptedClaimedTurn = Effect.Effect.Success<ReturnType<typeof claimUnpromptedTurn>>;

interface PostTurnsOptions {
  readonly turnId: string;
  readonly postIds: ReadonlyArray<string>;
}

interface PersonTurnSinceOptions extends PostTurnsOptions {
  readonly since: Date;
}

export const personTurnSince = Effect.fn("circleAgent.unprompted.personTurnSince")(function* ({
  turnId,
  postIds,
  since,
}: PersonTurnSinceOptions) {
  const db = yield* PrismaService;

  const newer = yield* db.circleAgentTurn.findFirst({
    where: {
      id: { not: turnId },
      postId: { in: [...postIds] },
      triggeredByMemberId: { not: null },
      createdAt: { gt: since },
    },
    select: { id: true },
  });

  return newer !== null;
});

export const openTurnOnPosts = Effect.fn("circleAgent.unprompted.openTurnOnPosts")(function* ({
  turnId,
  postIds,
}: PostTurnsOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const open = yield* db.circleAgentTurn.findFirst({
    where: {
      id: { not: turnId },
      postId: { in: [...postIds] },
      status: { in: ["pending", "acting"] },
      createdAt: { gte: new Date(now - Duration.toMillis(CIRCLE_AGENT_THREAD_WAIT_LIMIT)) },
    },
    select: { id: true },
  });

  return open !== null;
});
