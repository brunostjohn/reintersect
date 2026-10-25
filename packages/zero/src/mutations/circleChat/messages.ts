import { clampSortPath, decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { NotificationKeys } from "@reintersect/effect/schema";
import { Array, Effect, Option, Predicate, pipe } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { type SessionCtx, teamHead, teamMemberReadState } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import { clearActivityOnConversationOpen } from "#mutations/activityItem";
import { clearChatActivityReadThrough } from "#mutations/activityRead";
import { callClientMutators } from "#mutations/calls";
import { lockWritableCircle } from "#mutations/circleChat/access";
import {
  lockChatSendTarget,
  lockSessionTeamMember,
  placeChatMessage,
} from "#mutations/circleChat/delivery";
import {
  MarkChatReadArgsSchema,
  SendChatMessageArgsSchema,
  SetChatNotificationModeArgsSchema,
  StartChatCallArgsSchema,
} from "#mutations/circleChat/schemas";
import { requireChatQueueHead } from "#mutations/circleChat/staged";
import { createChatConversation, insertStreamEntry } from "#mutations/circleChat/surface";
import { joinCircle } from "#mutations/circleMembership";
import { advanceReadState } from "#mutations/circleState";
import { rejectUnfiledPolls } from "#mutations/documentPolls";
import { validateMemberDocument } from "#mutations/memberDocument";
import { markNotificationsReadByReadKey } from "#mutations/notifications";
import { markConversationSubscriberRead } from "#mutations/postSubscriberRead";
import { isBareStagedSend, stagedSend } from "#mutations/stagedMessages";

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
        uploadStaged,
        stagedUploads,
        queuedBehind,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const team = yield* lockWritableCircle({ teamId, ctx, access: "member" });
      const staged = yield* stagedSend({ uploadStaged, stagedUploads, queuedBehind, content });

      yield* Effect.transposeMapOption(Option.fromNullable(queuedBehind), (messageId) =>
        requireChatQueueHead({ messageId, teamId: team.id, postId, ctx }),
      );
      yield* validateMemberDocument({ type: "comments", document: content }).pipe(
        Effect.unless(() => isBareStagedSend({ staged, content })),
      );
      yield* joinCircle({ teamId: team.id, ctx, source: "message" }).pipe(
        Effect.when(() => Option.isNone(staged)),
      );

      const post = yield* lockChatSendTarget({ teamId: team.id, postId, replyToMessageId });

      if (Option.isSome(staged)) {
        yield* rejectUnfiledPolls(content).pipe(Effect.when(() => Option.isNone(post)));
        yield* tx.mutate.teamMessageBoardPostComment.insert({
          id,
          content,
          postId: Option.getOrNull(Option.map(post, ({ id: filedPostId }) => filedPostId)),
          teamId: team.id,
          replyToMessageId: replyToMessageId ?? null,
          filing: Option.isSome(post) ? "explicit" : "pending",
          createdAt: requestedCreatedAt,
          updatedAt: requestedCreatedAt,
          authorId: ctx.memberId,
          triggeredByMemberId: null,
          internal: false,
          uploadStaged: true,
          stagedUploads: staged.value,
        });

        return { filed: Option.isSome(post) };
      }

      const previousHead = teamHead(team).latestStreamEntryId;
      const eventId = clampSortPath({
        candidate: requestedEventId,
        lastSortPath: previousHead,
        nowMs: requestedCreatedAt,
      });
      const createdAt = eventId === requestedEventId ? requestedCreatedAt : decodeUlidTime(eventId);

      yield* placeChatMessage({
        ctx,
        team,
        post,
        id,
        content,
        replyToMessageId,
        postSubscriberId,
        eventId,
        createdAt,
        previousHead,
        write: "insert",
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
      const readThrough = teamMemberReadState(teamMember).chatReadEntryId;
      const team = yield* tx.run(builder.team.where("id", "=", teamId).related("head").one());
      const latestHead = Option.flatMapNullable(
        Option.fromNullable(team),
        (row) => teamHead(row).latestStreamEntryId,
      );
      const entry = yield* tx.run(
        builder.circleStreamEntry.where("id", "=", entryId).where("teamId", "=", teamId).one(),
      );
      const readUpTo = pipe(
        Option.fromNullable(entry),
        Option.flatMap(() => latestHead),
        Option.map((latest) => (entryId < latest ? entryId : latest)),
      );
      const chatReadEntryId = Option.match(readUpTo, {
        onNone: () => readThrough,
        onSome: (candidate) => maxActivityId(readThrough, candidate),
      });
      const advanced = chatReadEntryId !== readThrough;

      yield* Effect.transposeMapOption(readUpTo, (candidate) =>
        advanceReadState({ teamMemberId: teamMember.id, chatReadEntryId: candidate }),
      );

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
        caughtUp: Option.contains(latestHead, chatReadEntryId),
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
        engaged: true,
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
