import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { buildSortPath, createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import {
  adjustPostCounts,
  ensurePostCounts,
  findLockedAccessiblePost,
  lockPostRow,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, Order, pipe } from "effect";

interface RecordPostMentionEventsOptions {
  sourcePostId: string;
  sourceCommentId?: string;
  content: JSONContent;
  ctx: SessionCtx;
}

interface RecordMentionForTargetOptions {
  targetPostId: string;
  sourcePostId: string;
  sourceCommentId: string | null;
  ctx: SessionCtx;
}

interface InsertFirstMentionEventOptions {
  target: { id: string };
  sourcePostId: string;
  sourceCommentId: string | null;
  ctx: SessionCtx;
}

const mentionedTargetPostIds = (sourcePostId: string, content: JSONContent) =>
  pipe(
    getMentionedPostIds(content),
    Array.filter((id) => id !== sourcePostId),
    Array.sort(Order.string),
  );

const insertFirstMentionEvent = Effect.fn("postMentions.insertFirstMentionEvent.server")(
  function* ({ target, sourcePostId, sourceCommentId, ctx }: InsertFirstMentionEventOptions) {
    const tx = yield* TransactionService;

    const existing = yield* tx
      .run(
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", target.id)
          .where("kind", "=", "postMentioned")
          .where("sourcePostId", "=", sourcePostId)
          .one(),
      )
      .pipe(Effect.map(Option.fromNullable));

    const now = yield* Clock.currentTimeMillis;
    const eventId = createUlid(now);

    yield* Effect.gen(function* () {
      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        kind: "postMentioned",
        rootPostId: target.id,
        parentId: null,
        sortPath: buildSortPath(null, eventId),
        replyId: null,
        sourcePostId,
        sourceCommentId,
        actorMemberId: ctx.memberId,
      });
      yield* adjustPostCounts({ postId: target.id, commentDelta: 0, eventDelta: 1 });
    }).pipe(Effect.when(() => Option.isNone(existing)));
  },
);

const recordMentionForTarget = Effect.fn("postMentions.recordMentionForTarget.server")(function* ({
  targetPostId,
  sourcePostId,
  sourceCommentId,
  ctx,
}: RecordMentionForTargetOptions) {
  const target = yield* findLockedAccessiblePost({ postId: targetPostId, ctx }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("NoSuchElementException", () => Effect.succeedNone),
  );

  yield* Option.match(target, {
    onNone: () => Effect.void,
    onSome: (post) => insertFirstMentionEvent({ target: post, sourcePostId, sourceCommentId, ctx }),
  });
});

export const recordPostMentionEvents = Effect.fn("postMentions.recordPostMentionEvents.server")(
  function* ({ sourcePostId, sourceCommentId, content, ctx }: RecordPostMentionEventsOptions) {
    const targetPostIds = mentionedTargetPostIds(sourcePostId, content);

    yield* Effect.forEach(
      targetPostIds,
      (targetPostId) =>
        recordMentionForTarget({
          targetPostId,
          sourcePostId,
          sourceCommentId: sourceCommentId ?? null,
          ctx,
        }),
      { discard: true },
    );
  },
);

export const removePostMentionEventsBySource = Effect.fn("postMentions.removeBySource.server")(
  function* (sourcePostId: string) {
    const tx = yield* TransactionService;

    const events = yield* tx.run(
      builder.teamMessageBoardPostEvent
        .where("sourcePostId", "=", sourcePostId)
        .where("kind", "=", "postMentioned"),
    );
    const targetPostIds = pipe(
      events,
      Array.map(({ rootPostId }) => rootPostId),
      Array.sort(Order.string),
      Array.dedupe,
    );

    yield* Effect.forEach(targetPostIds, lockPostRow, { discard: true });
    yield* Effect.forEach(events, ({ id }) => tx.mutate.teamMessageBoardPostEvent.delete({ id }), {
      discard: true,
    });
    yield* Effect.forEach(
      targetPostIds,
      (targetPostId) =>
        Effect.gen(function* () {
          const ensured = yield* ensurePostCounts(targetPostId);
          const counts = yield* ensured;

          yield* adjustPostCounts({
            postId: targetPostId,
            commentDelta: 0,
            eventDelta: -1,
            activityAt: counts.updatedAt,
          });
        }),
      { discard: true },
    );
  },
);
