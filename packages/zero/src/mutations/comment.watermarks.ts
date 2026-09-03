import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, NotificationKeys } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { hasActiveTeamMemberBySession, isActiveTeamMemberBySession } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import {
  canonicalPostNotificationFields,
  canonicalThreadNotificationFields,
} from "#mutations/notificationPreferences";
import { markNotificationsReadByReadKey } from "#mutations/notifications";

const PostWatermarkSchema = Schema.Struct({
  seenReplyId: Schema.String,
  subscriberId: Cuid2Schema,
});

const ThreadWatermarkSchema = Schema.Struct({
  commentId: Schema.String,
  seenSubreplyId: Schema.String,
  subscriberId: Cuid2Schema,
});

export const MarkManyAsReadSchema = Schema.Struct({
  postId: Schema.String,
  post: Schema.optional(PostWatermarkSchema),
  threads: Schema.Array(ThreadWatermarkSchema).pipe(Schema.maxItems(200)),
}).pipe(
  Schema.filter(
    (args) =>
      args.post !== undefined || args.threads.length > 0 || "at least one watermark is required",
  ),
  Schema.filter(
    (args) =>
      pipe(
        args.threads,
        Array.map(({ commentId }) => commentId),
        HashSet.fromIterable,
        HashSet.size,
      ) === args.threads.length || "thread commentIds must be unique",
  ),
);

interface SeenComment {
  readonly id: string;
  readonly createdAt: number;
  readonly event: { readonly id: string } | undefined;
  readonly repliesToId: string | null;
}

interface ResolvedWatermark {
  readonly seenActivityId: string;
  readonly seenId: string;
  readonly seenTime: number;
  readonly subscriberId: string;
}

interface ResolvedThreadWatermark extends ResolvedWatermark {
  readonly commentId: string;
}

interface ResolveWatermarksOptions<C extends SeenComment> {
  post: { readonly seenReplyId: string; readonly subscriberId: string } | undefined;
  threads: ReadonlyArray<{
    readonly commentId: string;
    readonly seenSubreplyId: string;
    readonly subscriberId: string;
  }>;
  commentsById: HashMap.HashMap<string, C>;
}

const resolveWatermarks = <C extends SeenComment>({
  post,
  threads,
  commentsById,
}: ResolveWatermarksOptions<C>) => ({
  postWatermark: pipe(
    Option.fromNullable(post),
    Option.flatMap((entry) =>
      pipe(
        HashMap.get(commentsById, entry.seenReplyId),
        Option.filter((seen) => seen.repliesToId === null),
        Option.flatMap((seen) =>
          pipe(
            Option.fromNullable(seen.event),
            Option.map(
              (event): ResolvedWatermark => ({
                seenActivityId: event.id,
                seenId: seen.id,
                seenTime: seen.createdAt,
                subscriberId: entry.subscriberId,
              }),
            ),
          ),
        ),
      ),
    ),
  ),
  threadWatermarks: pipe(
    threads,
    Array.filterMap((entry) =>
      pipe(
        Option.all({
          root: HashMap.get(commentsById, entry.commentId),
          seen: HashMap.get(commentsById, entry.seenSubreplyId),
        }),
        Option.filter(
          ({ root, seen }) => root.repliesToId === null && seen.repliesToId === entry.commentId,
        ),
        Option.flatMap(({ seen }) =>
          pipe(
            Option.fromNullable(seen.event),
            Option.map(
              (event): ResolvedThreadWatermark => ({
                commentId: entry.commentId,
                seenActivityId: event.id,
                seenId: seen.id,
                seenTime: seen.createdAt,
                subscriberId: entry.subscriberId,
              }),
            ),
          ),
        ),
      ),
    ),
  ),
});

interface AdvancePostWatermarkOptions {
  currentActivityId: string | null;
  observedActivityId: string;
  postId: string;
  memberId: string;
  teamMemberId: string;
  watermark: ResolvedWatermark;
}

const advancePostWatermark = Effect.fn("advancePostWatermark")(function* ({
  currentActivityId,
  observedActivityId,
  postId,
  memberId,
  teamMemberId,
  watermark,
}: AdvancePostWatermarkOptions) {
  const tx = yield* TransactionService;

  const subscriber = yield* tx
    .run(
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));
  const caughtUp = currentActivityId !== null && currentActivityId <= observedActivityId;

  return yield* Option.match(subscriber, {
    onSome: (sub) => {
      const replyAdvanced = (sub.lastSeenReplyTime ?? 0) < watermark.seenTime;
      const activityAdvanced =
        caughtUp &&
        (sub.lastSeenActivityId === null || sub.lastSeenActivityId < observedActivityId);
      if (!(replyAdvanced || activityAdvanced)) return Effect.succeed(caughtUp);

      return tx.mutate.teamMessageBoardPostSubscriber
        .update({
          id: sub.id,
          ...(replyAdvanced
            ? { lastSeenReplyId: watermark.seenId, lastSeenReplyTime: watermark.seenTime }
            : {}),
          ...(activityAdvanced
            ? {
                hasUnreadActivity: false,
                lastSeenActivityId: maxActivityId(sub.lastSeenActivityId, observedActivityId),
              }
            : {}),
        })
        .pipe(Effect.as(caughtUp));
    },
    onNone: () =>
      tx.mutate.teamMessageBoardPostSubscriber
        .insert({
          id: watermark.subscriberId,
          postId,
          teamMemberId,
          ...canonicalPostNotificationFields("default"),
          hasUnreadActivity: !caughtUp,
          ...(caughtUp ? { lastSeenActivityId: observedActivityId } : {}),
          lastSeenReplyId: watermark.seenId,
          lastSeenReplyTime: watermark.seenTime,
        })
        .pipe(Effect.as(caughtUp)),
  });
});

interface AdvanceThreadWatermarksOptions {
  memberId: string;
  teamMemberId: string;
  watermarks: ReadonlyArray<ResolvedThreadWatermark>;
}

const advanceThreadWatermarks = Effect.fn("advanceThreadWatermarks")(function* ({
  memberId,
  teamMemberId,
  watermarks,
}: AdvanceThreadWatermarksOptions) {
  const tx = yield* TransactionService;

  const subscribers = yield* tx.run(
    builder.teamMessageBoardPostCommentThreadSubscriber
      .where(
        "commentId",
        "IN",
        pipe(
          watermarks,
          Array.map(({ commentId }) => commentId),
        ),
      )
      .whereExists("teamMember", (q) => q.where("memberId", "=", memberId)),
  );

  const subscriberByCommentId = pipe(
    subscribers,
    Array.map((sub) => [sub.commentId, sub] as const),
    HashMap.fromIterable,
  );

  const updates = pipe(
    watermarks,
    Array.filterMap((watermark) =>
      pipe(
        HashMap.get(subscriberByCommentId, watermark.commentId),
        Option.filter((sub) => (sub.lastSeenSubreplyTime ?? 0) < watermark.seenTime),
        Option.map((sub) => ({
          id: sub.id,
          lastSeenSubreplyId: watermark.seenId,
          lastSeenSubreplyTime: watermark.seenTime,
        })),
      ),
    ),
  );

  const inserts = pipe(
    watermarks,
    Array.filterMap((watermark) =>
      HashMap.has(subscriberByCommentId, watermark.commentId)
        ? Option.none()
        : Option.some({
            id: watermark.subscriberId,
            commentId: watermark.commentId,
            teamMemberId,
            ...canonicalThreadNotificationFields(false),
            lastSeenSubreplyId: watermark.seenId,
            lastSeenSubreplyTime: watermark.seenTime,
          }),
    ),
  );

  yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber
    .updateMany(updates)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(updates)));
  yield* tx.mutate.teamMessageBoardPostCommentThreadSubscriber
    .insertMany(inserts)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(inserts)));
});

export const commentWatermarkClientMutators = {
  markManyAsRead: defineEffectMutator(
    MarkManyAsReadSchema,
    Effect.fn("comment.markManyAsRead.client")(function* ({
      args: { postId, post, threads },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;

      const postRow = yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .whereExists("team", hasActiveTeamMemberBySession({ memberId, userId, orgId }))
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isNone(postRow)) return [];

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", postRow.value.teamId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isNone(teamMember)) return [];

      const referencedIds = pipe(
        threads,
        Array.flatMap(({ commentId, seenSubreplyId }) => [commentId, seenSubreplyId]),
        (ids) => (post === undefined ? ids : Array.append(ids, post.seenReplyId)),
        Array.dedupe,
      );

      const [commentsById, feedEvent] = yield* Effect.all([
        tx
          .run(
            builder.teamMessageBoardPostComment
              .where("id", "IN", referencedIds)
              .where("postId", "=", postId)
              .related("event"),
          )
          .pipe(
            Effect.map((comments) =>
              pipe(
                comments,
                Array.map((comment) => [comment.id, comment] as const),
                HashMap.fromIterable,
              ),
            ),
          ),
        tx
          .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
          .pipe(Effect.map(Option.fromNullable)),
      ]);

      const { postWatermark, threadWatermarks } = resolveWatermarks({
        post,
        threads,
        commentsById,
      });

      yield* Effect.annotateCurrentSpan({
        postId,
        requestedThreads: threads.length,
        resolvedThreads: threadWatermarks.length,
        postResolved: Option.isSome(postWatermark),
      });

      const notificationIds = yield* Option.match(postWatermark, {
        onNone: () => Effect.succeed([]),
        onSome: (watermark) => {
          const observedActivityId =
            pipe(
              threadWatermarks,
              Array.map(({ seenActivityId }) => seenActivityId),
              Array.reduce(watermark.seenActivityId, maxActivityId),
            ) ?? watermark.seenActivityId;

          return advancePostWatermark({
            currentActivityId: pipe(
              feedEvent,
              Option.flatMapNullable(({ activitySortPath }) => activitySortPath),
              Option.getOrNull,
            ),
            observedActivityId,
            postId,
            memberId,
            teamMemberId: teamMember.value.id,
            watermark,
          }).pipe(
            Effect.flatMap((advanced) =>
              advanced
                ? markNotificationsReadByReadKey({
                    ctx: { memberId, userId, orgId },
                    readKey: NotificationKeys.post(postId),
                  })
                : Effect.succeed([]),
            ),
          );
        },
      });

      yield* advanceThreadWatermarks({
        memberId,
        teamMemberId: teamMember.value.id,
        watermarks: threadWatermarks,
      }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(threadWatermarks)));

      return notificationIds;
    }),
  ),
};
