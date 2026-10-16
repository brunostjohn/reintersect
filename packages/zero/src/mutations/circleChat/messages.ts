import { clampSortPath, decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Array, Effect, Option, Predicate, pipe } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { isActiveTeamMemberBySession, type SessionCtx } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import { clearActivityOnChatReply, clearActivityOnConversationOpen } from "#mutations/activityItem";
import { clearChatActivityReadThrough } from "#mutations/activityRead";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import { callClientMutators } from "#mutations/calls";
import { lockCirclePost, lockWritableCircle } from "#mutations/circleChat/access";
import {
  MarkChatReadArgsSchema,
  SendChatMessageArgsSchema,
  SetChatNotificationModeArgsSchema,
  StartChatCallArgsSchema,
} from "#mutations/circleChat/schemas";
import { createChatConversation, insertStreamEntry } from "#mutations/circleChat/surface";
import { joinCircle } from "#mutations/circleMembership";
import {
  advanceReplyActivity,
  ensurePostFollow,
  insertReplyEventRows,
} from "#mutations/comment.utils";
import { rejectUnfiledPolls, syncDocumentPolls } from "#mutations/documentPolls";
import { lockTeamMemberRow } from "#mutations/locking";
import { validateMemberDocument } from "#mutations/memberDocument";
import { markNotificationsReadByReadKey } from "#mutations/notifications";
import { markConversationSubscriberRead } from "#mutations/postSubscriberRead";

interface SessionTeamMemberOptions {
  readonly teamId: string;
  readonly ctx: SessionCtx;
}

const findSessionTeamMember = Effect.fn("circleChat.findSessionTeamMember.client")(function* ({
  teamId,
  ctx,
}: SessionTeamMemberOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(isActiveTeamMemberBySession(ctx)(builder.teamMember).where("teamId", "=", teamId).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

const lockSessionTeamMember = Effect.fn("circleChat.lockSessionTeamMember.client")(function* (
  options: SessionTeamMemberOptions,
) {
  const candidate = yield* findSessionTeamMember(options);

  yield* lockTeamMemberRow(candidate.id);

  return yield* findSessionTeamMember(options);
});

interface KeepSenderCaughtUpOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly previousHead: string | null;
  readonly entryId: string;
}

const keepSenderCaughtUp = Effect.fn("circleChat.keepSenderCaughtUp.client")(function* ({
  ctx,
  teamId,
  previousHead,
  entryId,
}: KeepSenderCaughtUpOptions) {
  const tx = yield* TransactionService;

  const teamMember = yield* lockSessionTeamMember({ teamId, ctx });
  const readThrough = teamMember.chatReadEntryId;
  if (readThrough === null || (previousHead !== null && readThrough < previousHead)) return;

  yield* tx.mutate.teamMember.update({
    id: teamMember.id,
    chatReadEntryId: maxActivityId(readThrough, entryId),
  });
});

const nothingRead = () => ({
  notificationIds: Array.empty<string>(),
  advancedTo: Option.none<string>(),
  caughtUp: false,
});

interface MarkConversationsReadOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly teamMemberId: string;
  readonly readEntryId: string;
}

const markConversationsReadThrough = Effect.fn("circleChat.markConversationsReadThrough.client")(
  function* ({ ctx, teamId, teamMemberId, readEntryId }: MarkConversationsReadOptions) {
    const tx = yield* TransactionService;

    const unread = yield* tx.run(
      builder.teamMessageBoardPostSubscriber
        .where("teamMemberId", "=", teamMemberId)
        .where("hasUnreadActivity", "=", true)
        .whereExists("post", (post) => post.where("teamId", "=", teamId)),
    );
    const caughtUp = yield* Effect.filter(unread, ({ postId }) =>
      tx
        .run(
          builder.circleStreamEntry
            .where("teamId", "=", teamId)
            .where("id", ">", readEntryId)
            .where(({ or, cmp, exists }) =>
              or(
                cmp("postId", "=", postId),
                exists("message", (message) => message.where("postId", "=", postId)),
              ),
            )
            .one(),
        )
        .pipe(Effect.map(Predicate.isUndefined)),
    );
    const notificationIds = yield* Effect.forEach(
      caughtUp,
      Effect.fn("circleChat.markConversationRead.client")(function* (subscriber) {
        const readKey = NotificationKeys.post(subscriber.postId);

        yield* markConversationSubscriberRead(subscriber);

        const read = yield* markNotificationsReadByReadKey({ ctx, readKey });

        yield* clearActivityOnConversationOpen({ memberId: ctx.memberId, readKey });

        return read;
      }),
    );

    return Array.flatten(notificationIds);
  },
);

export const circleChatMessageMutators = {
  send: defineEffectMutator(
    SendChatMessageArgsSchema,
    Effect.fn("circleChat.send.client")(function* ({
      args: {
        teamId,
        id,
        eventId: requestedEventId,
        createdAt: requestedCreatedAt,
        content,
        replyToMessageId,
        postId,
        postSubscriberId,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* lockWritableCircle({ teamId, ctx, access: "member" });
      const eventId = clampSortPath({
        candidate: requestedEventId,
        lastSortPath: team.latestStreamEntryId,
        nowMs: requestedCreatedAt,
      });
      const createdAt = eventId === requestedEventId ? requestedCreatedAt : decodeUlidTime(eventId);

      yield* validateMemberDocument({ type: "comments", document: content });
      yield* joinCircle({ teamId: team.id, ctx, source: "message" });

      const post = yield* Effect.transposeMapOption(Option.fromNullable(postId), (filedPostId) =>
        lockCirclePost(team.id, filedPostId),
      );

      if (Option.exists(post, ({ mergedIntoPostId }) => mergedIntoPostId !== null)) {
        return yield* new InvalidArgumentException({
          message: "That conversation was merged into another one",
          argumentName: "postId",
        });
      }

      yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (targetId) =>
        tx
          .run(
            builder.teamMessageBoardPostComment
              .where("id", "=", targetId)
              .where("teamId", "=", team.id)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable)),
      );

      yield* Option.match(post, {
        onNone: () =>
          rejectUnfiledPolls(content).pipe(
            Effect.andThen(() =>
              tx.mutate.teamMessageBoardPostComment.insert({
                id,
                content,
                postId: null,
                teamId: team.id,
                replyToMessageId: replyToMessageId ?? null,
                filing: "pending",
                createdAt,
                updatedAt: createdAt,
                authorId: ctx.memberId,
                triggeredByMemberId: null,
                internal: false,
              }),
            ),
          ),
        onSome: Effect.fn("circleChat.send.filed.client")(function* (filedPost) {
          const placement = yield* insertReplyEventRows({
            id,
            postId: filedPost.id,
            teamId: team.id,
            content,
            replyToMessageId,
            createdAt,
            eventId,
            authorId: ctx.memberId,
            triggeredByMemberId: null,
            streamEntry: "byCaller",
          });
          const publishedContent = yield* syncDocumentPolls({
            content,
            postId: filedPost.id,
            commentId: id,
            memberId: ctx.memberId,
          });

          yield* tx.mutate.teamMessageBoardPostComment
            .update({ id, content: publishedContent })
            .pipe(Effect.when(() => publishedContent !== content));
          yield* promoteLockedAppConversation({
            post: filedPost,
            team,
            eventId,
            createdAt,
            promotedByMemberId: ctx.memberId,
          }).pipe(
            Effect.when(() => filedPost.appStreamId !== null && filedPost.promotedAt === null),
          );
          yield* advanceReplyActivity({
            postId: filedPost.id,
            team,
            eventId,
            mintedParent: placement.mintedParent,
          });

          const teamMember = yield* findSessionTeamMember({ teamId: team.id, ctx });

          yield* Effect.transposeMapOption(Option.fromNullable(postSubscriberId), (subscriberId) =>
            ensurePostFollow({ postId: filedPost.id, teamMemberId: teamMember.id, subscriberId }),
          );
        }),
      });

      yield* clearActivityOnChatReply({ memberId: ctx.memberId, postId, replyToMessageId });
      yield* insertStreamEntry({
        id: eventId,
        teamId: team.id,
        kind: "message",
        messageId: id,
        createdAt,
      });
      yield* keepSenderCaughtUp({
        ctx,
        teamId: team.id,
        previousHead: team.latestStreamEntryId,
        entryId: eventId,
      });

      return { filed: Option.isSome(post) };
    }),
  ),
  markRead: defineEffectMutator(
    MarkChatReadArgsSchema,
    Effect.fn("circleChat.markRead.client")(function* ({ args: { teamId, entryId }, ctx }) {
      const tx = yield* TransactionService;

      const membership = yield* Effect.optionFromOptional(lockSessionTeamMember({ teamId, ctx }));

      if (Option.isNone(membership)) return nothingRead();

      const teamMember = membership.value;
      const team = yield* tx.run(builder.team.where("id", "=", teamId).one());
      const entry = yield* tx.run(
        builder.circleStreamEntry.where("id", "=", entryId).where("teamId", "=", teamId).one(),
      );
      const chatReadEntryId = pipe(
        Option.fromNullable(entry),
        Option.flatMap(() => Option.fromNullable(team?.latestStreamEntryId)),
        Option.match({
          onNone: () => teamMember.chatReadEntryId,
          onSome: (latest) =>
            maxActivityId(teamMember.chatReadEntryId, entryId < latest ? entryId : latest),
        }),
      );
      const advanced = chatReadEntryId !== teamMember.chatReadEntryId;

      yield* tx.mutate.teamMember
        .update({ id: teamMember.id, chatReadEntryId })
        .pipe(Effect.when(() => advanced));

      if (team?.kind !== "chat" || chatReadEntryId == null) return nothingRead();

      const notificationIds = yield* markConversationsReadThrough({
        ctx,
        teamId,
        teamMemberId: teamMember.id,
        readEntryId: chatReadEntryId,
      });

      yield* clearChatActivityReadThrough({
        memberId: ctx.memberId,
        teamId,
        readEntryId: chatReadEntryId,
      });

      return {
        notificationIds,
        advancedTo: Option.liftPredicate(chatReadEntryId, () => advanced),
        caughtUp: chatReadEntryId === team.latestStreamEntryId,
      };
    }),
  ),
  setNotificationMode: defineEffectMutator(
    SetChatNotificationModeArgsSchema,
    Effect.fn("circleChat.setNotificationMode.client")(function* ({ args: { teamId, mode }, ctx }) {
      const tx = yield* TransactionService;

      const teamMember = yield* lockSessionTeamMember({ teamId, ctx });

      yield* tx.mutate.teamMember.update({ id: teamMember.id, chatNotificationMode: mode });

      return { teamId, mode, changed: teamMember.chatNotificationMode !== mode };
    }),
  ),
  startCall: defineEffectMutator(
    StartChatCallArgsSchema,
    Effect.fn("circleChat.startCall.client")(function* ({
      args: { teamId, entryId, createdAt, call },
      ctx,
    }) {
      const team = yield* lockWritableCircle({ teamId, ctx, access: "member" });
      const titleText = call.title ?? "";

      yield* createChatConversation({
        postId: call.postId,
        teamId: team.id,
        titleText,
        titleSource: titleText === "" ? "machine" : "person",
        authorId: ctx.memberId,
        createdAt,
        participantMemberIds: [ctx.memberId],
      });
      yield* callClientMutators.create.effect({ args: call, ctx });
      yield* insertStreamEntry({
        id: entryId,
        teamId: team.id,
        kind: "call",
        callId: call.callId,
        createdAt,
      });

      return { postId: call.postId, callId: call.callId };
    }),
  ),
};
