import type { LiveSchema, UpdateValue } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import {
  type ConversationStateRow,
  conversationTurnState,
  type PostCountsRow,
} from "#helpers/index";
import {
  lockAgentConversationRow,
  lockConversationStateRow,
  lockPostCountsRow,
  lockPostRow,
} from "#mutations/locking";

export type ConversationStateUpdate = Omit<
  UpdateValue<LiveSchema["tables"]["memberAgentConversationState"]>,
  "updatedAt"
>;

export interface AdjustPostCountsOptions {
  readonly postId: string;
  readonly commentDelta: number;
  readonly eventDelta: number;
  readonly appEventDelta?: number;
  readonly activityAt?: number;
}

const readConversationState = Effect.fn("turnState.readConversationState.client")(function* (
  conversationId: string,
) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.memberAgentConversationState.where("id", "=", conversationId).one())
    .pipe(Effect.map(Option.fromNullable));
});

const readPostCounts = Effect.fn("turnState.readPostCounts.client")(function* (postId: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.teamMessageBoardPostCounts.where("id", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));
});

const createConversationStateFromLegacy = Effect.fn("turnState.createConversationState.client")(
  function* (conversationId: string) {
    const tx = yield* TransactionService;

    const conversation = yield* tx
      .run(builder.memberAgentConversation.where("id", "=", conversationId).one())
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return Option.none<ConversationStateRow>();

    const legacy = conversation.value;
    const state = {
      id: conversationId,
      ...conversationTurnState({ ...legacy, state: undefined }),
      updatedAt: legacy.updatedAt,
    };
    const idle =
      legacy.legacyOngoingStreamId === null &&
      legacy.legacyGenerationRequestedAt === null &&
      legacy.legacyGenerationRequestedById === null &&
      !legacy.legacyHasError &&
      legacy.legacyQueuePausedAt === null;

    yield* tx.mutate.memberAgentConversationState.insert(state);
    yield* tx.mutate.memberAgentConversation
      .update({
        id: conversationId,
        legacyOngoingStreamId: null,
        legacyGenerationRequestedAt: null,
        legacyGenerationRequestedById: null,
        legacyHasError: false,
        legacyQueuePausedAt: null,
      })
      .pipe(Effect.unless(() => idle));

    return Option.some<ConversationStateRow>(state);
  },
);

export const ensureConversationState = Effect.fn("turnState.ensureConversationState.client")(
  function* (conversationId: string) {
    yield* lockConversationStateRow(conversationId);

    const existing = yield* readConversationState(conversationId);

    if (Option.isSome(existing)) return existing;

    yield* lockAgentConversationRow(conversationId);
    yield* lockConversationStateRow(conversationId);

    const locked = yield* readConversationState(conversationId);

    if (Option.isSome(locked)) return locked;

    return yield* createConversationStateFromLegacy(conversationId);
  },
);

export const updateConversationState = Effect.fn("turnState.updateConversationState.client")(
  function* (update: ConversationStateUpdate) {
    const tx = yield* TransactionService;

    const now = yield* Clock.currentTimeMillis;

    yield* ensureConversationState(update.id);
    yield* tx.mutate.memberAgentConversationState.update({ ...update, updatedAt: now });
  },
);

export const ensurePostCounts = Effect.fn("turnState.ensurePostCounts.client")(function* (
  postId: string,
) {
  const tx = yield* TransactionService;

  yield* lockPostCountsRow(postId);

  const existing = yield* readPostCounts(postId);

  if (Option.isSome(existing)) return existing;

  yield* lockPostRow(postId);
  yield* lockPostCountsRow(postId);

  const locked = yield* readPostCounts(postId);

  if (Option.isSome(locked)) return locked;

  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(post)) return Option.none<PostCountsRow>();

  const counts = {
    id: postId,
    commentCount: post.value.legacyCommentCount,
    eventCount: post.value.legacyEventCount,
    appEventCount: post.value.legacyAppEventCount,
    lastAppEventAt: post.value.lastAppActivityAt,
    updatedAt: post.value.updatedAt,
  };

  yield* tx.mutate.teamMessageBoardPostCounts.insert(counts);

  return Option.some<PostCountsRow>(counts);
});

export const adjustPostCounts = Effect.fn("turnState.adjustPostCounts.client")(function* ({
  postId,
  commentDelta,
  eventDelta,
  appEventDelta = 0,
  activityAt,
}: AdjustPostCountsOptions) {
  const tx = yield* TransactionService;

  const now = yield* Clock.currentTimeMillis;
  const ensured = yield* ensurePostCounts(postId);
  const counts = yield* ensured;
  const stamp = activityAt ?? now;
  const lastAppEventAt =
    appEventDelta > 0 ? Math.max(counts.lastAppEventAt ?? stamp, stamp) : counts.lastAppEventAt;

  yield* tx.mutate.teamMessageBoardPostCounts.update({
    id: postId,
    commentCount: Math.max(0, counts.commentCount + commentDelta),
    eventCount: Math.max(0, counts.eventCount + eventDelta),
    appEventCount: Math.max(0, counts.appEventCount + appEventDelta),
    lastAppEventAt,
    updatedAt: Math.max(counts.updatedAt, stamp),
  });
});
