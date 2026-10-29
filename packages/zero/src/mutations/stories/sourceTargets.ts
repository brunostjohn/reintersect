import type { SessionCtx } from "#helpers/types";
import type { StoryAddableSourceKind } from "#mutations/stories/schemas";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  agentChatSourceKey,
  agentChatStoryGate,
  CONNECT_RECEIVING_PEER_STATUSES,
  type ConnectPeerStatus,
  callSourceKey,
  circleStoryGate,
  codingSessionSourceKey,
  conversationSourceKey,
  decisionSourceKey,
  memberStoryGate,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, pipe } from "effect";
import { builder } from "#builder";
import { accessibleAgentConversationById, inAccessibleTeamBySession } from "#helpers/index";
import { unavailable } from "#mutations/stories/access";
import { visibleCall } from "#queries/calls";

export const STORY_SOURCE_UNAVAILABLE_MESSAGE = "That source isn't available.";

interface SourceCircle {
  readonly id: string;
  readonly visibility: string;
  readonly external: boolean;
  readonly connectPeer?: { readonly status: ConnectPeerStatus } | null;
}

const isUngatedCircle = ({ visibility, external, connectPeer }: SourceCircle) =>
  visibility === "public" &&
  !external &&
  Option.match(Option.fromNullable(connectPeer), {
    onNone: () => true,
    onSome: ({ status }) => !pipe(CONNECT_RECEIVING_PEER_STATUSES, Array.contains(status)),
  });

const circleSourceGate = (circle: SourceCircle) =>
  isUngatedCircle(circle) ? null : circleStoryGate(circle.id);

interface CallPlace {
  readonly team: SourceCircle | undefined;
  readonly dmMemberAId: string | null;
  readonly dmMemberBId: string | null;
}

const callSourceGate = ({ team, dmMemberAId, dmMemberBId }: CallPlace) =>
  Option.match(Option.fromNullable(team), {
    onNone: () =>
      Option.map(
        Option.all([Option.fromNullable(dmMemberAId), Option.fromNullable(dmMemberBId)]),
        ([memberAId, memberBId]) => pairStoryGate(memberAId, memberBId),
      ),
    onSome: (circle) => Option.some(circleSourceGate(circle)),
  });

interface SourceTargetOptions {
  readonly ctx: SessionCtx;
  readonly targetId: string;
}

const conversationTarget = Effect.fn("stories.conversationTarget.client")(function* ({
  ctx,
  targetId,
}: SourceTargetOptions) {
  const tx = yield* TransactionService;

  const { post, team } = yield* tx
    .run(
      inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost.where("id", "=", targetId))
        .related("team", (circle) => circle.related("connectPeer"))
        .related("card")
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.andThen((row) =>
        Option.map(Option.fromNullable(row.team), (circle) => ({ post: row, team: circle })),
      ),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );

  return {
    columns: { postId: post.id },
    sourceKey: conversationSourceKey(post.id),
    gate: circleSourceGate(team),
    occurredAt: post.createdAt,
    lastActivityAt: post.card?.lastMessageAt ?? post.createdAt,
  };
});

const decisionTarget = Effect.fn("stories.decisionTarget.client")(function* ({
  ctx,
  targetId,
}: SourceTargetOptions) {
  const tx = yield* TransactionService;

  const { decision, team } = yield* tx
    .run(
      builder.teamMessageBoardPostDecision
        .where("id", "=", targetId)
        .whereExists("post", inAccessibleTeamBySession(ctx))
        .related("post", (post) => post.related("team", (circle) => circle.related("connectPeer")))
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.andThen((row) =>
        Option.map(Option.fromNullable(row.post?.team), (circle) => ({
          decision: row,
          team: circle,
        })),
      ),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );

  return {
    columns: { decisionId: decision.id },
    sourceKey: decisionSourceKey(decision.id),
    gate: circleSourceGate(team),
    occurredAt: decision.createdAt,
    lastActivityAt: decision.updatedAt,
  };
});

const callTarget = Effect.fn("stories.callTarget.client")(function* ({
  ctx,
  targetId,
}: SourceTargetOptions) {
  const tx = yield* TransactionService;

  const { call, gate } = yield* tx
    .run(
      visibleCall(ctx)(builder.call.where("id", "=", targetId))
        .related("team", (circle) => circle.related("connectPeer"))
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.andThen((row) =>
        Option.map(callSourceGate(row), (rowGate) => ({ call: row, gate: rowGate })),
      ),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );
  const occurredAt = call.startedAt ?? call.createdAt;

  return {
    columns: { callId: call.id },
    sourceKey: callSourceKey(call.id),
    gate,
    occurredAt,
    lastActivityAt: call.endedAt ?? occurredAt,
  };
});

const agentChatTarget = Effect.fn("stories.agentChatTarget.client")(function* ({
  ctx,
  targetId,
}: SourceTargetOptions) {
  const tx = yield* TransactionService;

  const chat = yield* tx
    .run(
      accessibleAgentConversationById(
        ctx,
        targetId,
      )(builder.memberAgentConversation)
        .where("organizationId", "=", ctx.orgId)
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );

  return {
    columns: { agentConversationId: chat.id },
    sourceKey: agentChatSourceKey(chat.id),
    gate: agentChatStoryGate(chat.id),
    occurredAt: chat.createdAt,
    lastActivityAt: chat.lastMessageAt,
  };
});

const codingSessionTarget = Effect.fn("stories.codingSessionTarget.client")(function* ({
  ctx,
  targetId,
}: SourceTargetOptions) {
  const tx = yield* TransactionService;

  const session = yield* tx
    .run(
      builder.agentCodingSession
        .where("id", "=", targetId)
        .where("memberId", "=", ctx.memberId)
        .where("organizationId", "=", ctx.orgId)
        .one(),
    )
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", unavailable(STORY_SOURCE_UNAVAILABLE_MESSAGE)),
    );

  return {
    columns: { codingSessionId: session.id },
    sourceKey: codingSessionSourceKey(session.id),
    gate: memberStoryGate(session.memberId),
    occurredAt: session.createdAt,
    lastActivityAt: session.lastEventAt,
  };
});

interface ResolveSourceTargetOptions extends SourceTargetOptions {
  readonly kind: StoryAddableSourceKind;
}

export const resolveSourceTarget = ({ ctx, kind, targetId }: ResolveSourceTargetOptions) =>
  Match.value(kind).pipe(
    Match.when("conversation", () => conversationTarget({ ctx, targetId })),
    Match.when("call", () => callTarget({ ctx, targetId })),
    Match.when("decision", () => decisionTarget({ ctx, targetId })),
    Match.when("agentChat", () => agentChatTarget({ ctx, targetId })),
    Match.when("codingSession", () => codingSessionTarget({ ctx, targetId })),
    Match.exhaustive,
  );
