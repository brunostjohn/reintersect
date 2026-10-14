import type {
  AppendReplyOptions,
  CreateConversationOptions,
  DeleteConversationOptions,
  DeleteReplyOptions,
  EditConversationOptions,
  EditReplyOptions,
  RenameConversationOptions,
  TombstoneConversationOptions,
  TombstoneReplyOptions,
} from "#circleTimeline/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  recordConversationReply,
  unfileStreamMessages,
  writeConversationSurface,
} from "@reintersect/database/circleChat/prisma";
import { buildSortPath, subtreeRange } from "@reintersect/database/ulid";
import { assertPostIdValid, slugifyPostTitle } from "@reintersect/tiptap/utils";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { makeAppendCallEvent } from "#circleTimeline/callEvent";
import { makeAppendChatMessage } from "#circleTimeline/chatMessage";
import { CircleTimelineTeamNotFoundError } from "#circleTimeline/errors";
import { mintEventId } from "#circleTimeline/eventId";
import { countsInFeed, makeTimelineRecords, withTransaction } from "#circleTimeline/records";
import { recordConversationTombstone, recordMessageTombstones } from "#circleTimeline/tombstones";

export class CircleTimelineWriter extends Effect.Service<CircleTimelineWriter>()(
  "CircleTimelineWriter",
  {
    dependencies: [PrismaService.Default],

    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      const { findPost, findReply, findParentEvent, recordActivity } = makeTimelineRecords(db);
      const appendCallEvent = makeAppendCallEvent(db);
      const withDb = Effect.provideService(PrismaService, db);

      const createConversation = Effect.fn("circleTimeline.createConversation")(function* ({
        teamId,
        authorActorId,
        title,
        content,
        createdAt: requestedAt,
        postId: requestedPostId,
        eventId: requestedEventId,
        aiGeneratedTitle,
      }: CreateConversationOptions) {
        yield* Effect.annotateCurrentSpan({ "circle.id": teamId });

        const team = yield* db.team
          .findUnique({ where: { id: teamId }, select: { latestActivityId: true } })
          .pipe(
            Effect.andThen(Option.fromNullable),
            Effect.catchTag(
              "NoSuchElementException",
              () => new CircleTimelineTeamNotFoundError({ teamId }),
            ),
          );
        const nowMs = yield* Clock.currentTimeMillis;
        const { eventId, createdAt } = yield* mintEventId({
          createdAt: requestedAt,
          eventId: Option.fromNullable(requestedEventId),
          floor: [team.latestActivityId],
          nowMs,
        });
        const slug = yield* slugifyPostTitle(title);
        const postId = requestedPostId ?? `${slug}-${eventId.slice(-8).toLowerCase()}`;

        yield* assertPostIdValid(postId, slug);

        yield* db.teamMessageBoardPost.create({
          data: {
            id: postId,
            title,
            content,
            teamId,
            authorId: authorActorId,
            aiGeneratedTitle: aiGeneratedTitle ?? null,
            createdAt,
            updatedAt: createdAt,
            commentCount: 0,
            eventCount: 0,
            appEventCount: 0,
            seeded: false,
          },
        });
        yield* db.teamMessageBoardEvent.create({
          data: { id: eventId, teamId, postId, sortPath: eventId, activitySortPath: eventId },
        });
        yield* db.teamMessageBoardActivity.create({
          data: { id: eventId, createdAt, teamId, postId, actorId: authorActorId },
        });
        yield* db.team.update({
          where: { id: teamId },
          data: {
            postCount: { increment: 1 },
            eventCount: { increment: 1 },
            latestActivityId: eventId,
          },
        });
        yield* writeConversationSurface({
          postId,
          title: surfaceTitle({ title, aiGeneratedTitle: aiGeneratedTitle ?? null }),
          feedEventId: Option.some(eventId),
        }).pipe(withDb);

        return { postId, eventId, createdAt };
      }, withTransaction);

      const appendReply = Effect.fn("circleTimeline.appendReply")(function* ({
        postId,
        authorActorId,
        content,
        createdAt: requestedAt,
        repliesToId,
        replyToMessageId,
        internal,
        commentId: requestedCommentId,
        eventId: requestedEventId,
      }: AppendReplyOptions) {
        yield* Effect.annotateCurrentSpan({ "post.id": postId });

        const post = yield* findPost(postId);
        const parent = yield* Effect.transposeMapOption(
          Option.fromNullable(repliesToId),
          (parentId) => findParentEvent(postId, parentId),
        );
        const tail = yield* db.teamMessageBoardPostEvent.findFirst({
          where: { rootPostId: postId },
          orderBy: { id: "desc" },
          select: { id: true },
        });
        const nowMs = yield* Clock.currentTimeMillis;
        const { eventId, createdAt } = yield* mintEventId({
          createdAt: requestedAt,
          eventId: Option.fromNullable(requestedEventId),
          floor: [post.team.latestActivityId, tail?.id ?? null],
          nowMs,
        });
        const commentId = requestedCommentId ?? createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId,
            teamId: post.teamId,
            authorId: authorActorId,
            content,
            repliesToId: repliesToId ?? null,
            replyToMessageId: replyToMessageId ?? null,
            internal: internal ?? false,
            createdAt,
            updatedAt: createdAt,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: eventId,
            kind: "reply",
            rootPostId: postId,
            parentId: Option.getOrNull(Option.map(parent, ({ id }) => id)),
            sortPath: buildSortPath(
              Option.getOrNull(Option.map(parent, ({ sortPath }) => sortPath)),
              eventId,
            ),
            replyId: commentId,
          },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: {
            commentCount: { increment: 1 },
            eventCount: { increment: 1 },
            updatedAt: createdAt,
          },
        });

        yield* recordActivity({
          eventId,
          createdAt,
          teamId: post.teamId,
          postId,
          replyId: commentId,
          actorId: authorActorId,
        }).pipe(Effect.when(() => countsInFeed(post)));
        yield* recordConversationReply({
          postId,
          teamId: post.teamId,
          authorActorId,
          createdAt,
        }).pipe(
          withDb,
          Effect.unless(() => internal === true),
        );

        return { commentId, eventId, createdAt };
      }, withTransaction);

      const appendChatMessage = makeAppendChatMessage(db, appendReply);

      const editConversation = Effect.fn("circleTimeline.editConversation")(function* ({
        postId,
        title,
        content,
        editedAt,
      }: EditConversationOptions) {
        yield* Effect.annotateCurrentSpan({ "post.id": postId });

        yield* findPost(postId);
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { title, content, editedAt, updatedAt: editedAt },
        });
      }, withTransaction);

      const renameConversation = Effect.fn("circleTimeline.renameConversation")(function* ({
        postId,
        title,
      }: RenameConversationOptions) {
        yield* Effect.annotateCurrentSpan({ "post.id": postId });

        const post = yield* findPost(postId);

        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { title, updatedAt: post.updatedAt },
        });
      }, withTransaction);

      const editReply = Effect.fn("circleTimeline.editReply")(function* ({
        commentId,
        content,
        editedAt,
      }: EditReplyOptions) {
        yield* Effect.annotateCurrentSpan({ "comment.id": commentId });

        yield* findReply(commentId);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: commentId },
          data: { content, editedAt, updatedAt: editedAt },
        });
      }, withTransaction);

      const deleteConversation = Effect.fn("circleTimeline.deleteConversation")(function* ({
        postId,
      }: DeleteConversationOptions) {
        yield* Effect.annotateCurrentSpan({ "post.id": postId });

        const post = yield* findPost(postId);

        yield* unfileStreamMessages(postId).pipe(withDb);
        yield* db.teamMessageBoardPost.delete({ where: { id: postId } });

        const team = yield* db.team.findUniqueOrThrow({
          where: { id: post.teamId },
          select: { orgId: true, postCount: true, eventCount: true },
        });
        const postDelta = countsInFeed(post) ? 1 : 0;
        const eventDelta = post.feedEvent === null ? 0 : 1;

        yield* db.team.update({
          where: { id: post.teamId },
          data: {
            postCount: Math.max(0, team.postCount - postDelta),
            eventCount: Math.max(0, team.eventCount - eventDelta),
          },
        });
        yield* Effect.when(
          recordConversationTombstone({
            organizationId: team.orgId,
            teamId: post.teamId,
            entityId: postId,
          }).pipe(withDb),
          () => !post.fromChat,
        );
      }, withTransaction);

      const deleteReply = Effect.fn("circleTimeline.deleteReply")(function* ({
        commentId,
      }: DeleteReplyOptions) {
        yield* Effect.annotateCurrentSpan({ "comment.id": commentId });

        const reply = yield* findReply(commentId);
        const post = yield* Effect.transposeMapOption(Option.fromNullable(reply.postId), findPost);
        const filedEvent = Option.all({ post, event: Option.fromNullable(reply.event) });
        const removedEvents = yield* Option.match(filedEvent, {
          onNone: () => Effect.succeed(0),
          onSome: ({ post: { id: rootPostId }, event: { sortPath } }) => {
            const range = subtreeRange(sortPath);

            return db.teamMessageBoardPostEvent
              .count({
                where: { rootPostId, sortPath: { gte: range.min, lte: range.max } },
              })
              .pipe(Effect.map((children) => children + 1));
          },
        });
        const removedAppReplies = yield* db.teamMessageBoardPostComment.count({
          where: {
            OR: [{ id: commentId }, { repliesToId: commentId }],
            author: { kind: "app" },
          },
        });

        yield* recordMessageTombstones({
          OR: [{ id: commentId }, { repliesToId: commentId }],
        }).pipe(withDb);
        yield* db.teamMessageBoardPostComment.delete({ where: { id: commentId } });
        yield* Effect.transposeMapOption(post, (filed) =>
          db.teamMessageBoardPost.update({
            where: { id: filed.id },
            data: {
              commentCount: Math.max(0, filed.commentCount - Math.max(1, removedEvents)),
              eventCount: Math.max(0, filed.eventCount - removedEvents),
              appEventCount: Math.max(0, filed.appEventCount - removedAppReplies),
              updatedAt: filed.updatedAt,
            },
          }),
        );
      }, withTransaction);

      const tombstoneConversation = Effect.fn("circleTimeline.tombstoneConversation")(function* ({
        postId,
        title,
        content,
      }: TombstoneConversationOptions) {
        yield* Effect.annotateCurrentSpan({ "post.id": postId });

        yield* findPost(postId);
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { title, content, aiGeneratedTitle: null, aiGeneratedSummary: null },
        });
      }, withTransaction);

      const tombstoneReply = Effect.fn("circleTimeline.tombstoneReply")(function* ({
        commentId,
        content,
      }: TombstoneReplyOptions) {
        yield* Effect.annotateCurrentSpan({ "comment.id": commentId });

        yield* findReply(commentId);
        yield* db.teamMessageBoardPostComment.update({
          where: { id: commentId },
          data: { content },
        });
        yield* recordMessageTombstones({ id: commentId }).pipe(withDb);
      }, withTransaction);

      return {
        createConversation,
        appendReply,
        appendChatMessage,
        appendCallEvent,
        editConversation,
        renameConversation,
        editReply,
        deleteConversation,
        deleteReply,
        tombstoneConversation,
        tombstoneReply,
      };
    }),
  },
) {}
