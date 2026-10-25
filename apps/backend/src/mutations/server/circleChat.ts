import { createCallOnServer } from "@reintersect/background-jobs";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  TiptapContentSchema,
  TiptapPossiblyEmptyContentSchema,
} from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { teamHead } from "@reintersect/zero/helpers";
import {
  ConfirmAgreedArgsSchema,
  CreateCircleStatusArgsSchema,
  chatSendFloorMs,
  circleChatClientMutators,
  createChatConversation,
  DismissAgreedArgsSchema,
  DismissProactiveArgsSchema,
  DropStagedChatMessageArgsSchema,
  findLockedAccessibleTeamById,
  insertStreamEntry,
  lockPostMentionParticipants,
  MarkChatReadArgsSchema,
  MarkStagedChatMessageFailedArgsSchema,
  MergeConversationsArgsSchema,
  MoveMessagesArgsSchema,
  PublishStagedChatMessageArgsSchema,
  RemoveCircleStatusArgsSchema,
  RenameCircleStatusArgsSchema,
  RenameConversationArgsSchema,
  ReviewStatusProposalArgsSchema,
  SendChatMessageArgsSchema,
  SetChatNotificationModeArgsSchema,
  SetConversationStatusArgsSchema,
  SplitConversationArgsSchema,
  StartChatCallArgsSchema,
  StartConversationArgsSchema,
  UnmergeConversationArgsSchema,
} from "@reintersect/zero/mutations";
import { findMergeCorrection, writeCorrection } from "@reintersect/zero/server";
import { Array, Clock, Effect, Option, Schema } from "effect";
import {
  scheduleAppConversationAgreed,
  scheduleAppMessageFiled,
  withAppConversationUpdate,
} from "#apps/events/chatStructure";
import { rejectAgentBlock } from "#circleAgent/trigger";
import { requireCircleChat } from "#circleChat/availability";
import {
  completeChatMessageSend,
  deferCorrectionMade,
  deferStatusChangeNotifications,
} from "#circleChat/effects";
import { withCircleChatHooks } from "#circleChat/hooks";
import { markChatNotificationsReadThrough } from "#circleChat/readNotifications";
import { schedulePostSync } from "#meilisearchSync";
import { clampEventArgs } from "#mutations/server/createdAt";
import { decisionServerMutators } from "#mutations/server/decision";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { rejectInvalidTables } from "#mutations/server/tableValidation";
import { publishStagedChatMessage } from "#stagedMessages/circle";
import { stagedSendContentIssue } from "#stagedMessages/content";
import { defineServerEffectMutator } from "#zero/effect/server";

const SendChatMessageServerArgsSchema = Schema.Struct({
  ...SendChatMessageArgsSchema.fields,
  content: TiptapPossiblyEmptyContentSchema,
}).pipe(Schema.filter(stagedSendContentIssue));

const PublishStagedChatMessageServerArgsSchema = Schema.Struct({
  ...PublishStagedChatMessageArgsSchema.fields,
  content: TiptapContentSchema,
});

const ulidMs = (id: string | null | undefined) =>
  Option.match(Option.fromNullable(id), { onNone: () => 0, onSome: decodeUlidTime });

export const circleChatServerMutators = {
  send: defineServerEffectMutator(
    SendChatMessageServerArgsSchema,
    Effect.fn("circleChat.send.server")(function* ({
      args: {
        teamId,
        id,
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        content: submittedContent,
        replyToMessageId,
        postId,
        postSubscriberId,
        uploadStaged,
        stagedUploads,
        queuedBehind,
      },
      ctx,
    }) {
      const staged = uploadStaged === true;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);
      yield* requireCircleChat({ teamId, ctx });
      yield* Effect.transposeMapOption(Option.fromNullable(postId), (sourcePostId) =>
        lockPostMentionParticipants({ sourcePostId, content: submittedContent, ctx }),
      ).pipe(Effect.unless(() => staged));

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "member" });
      const { content, count: quoteCount } = yield* validateQuotes({
        content: submittedContent,
        ctx,
      });
      const floorMs = yield* chatSendFloorMs({ team, postId });
      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs,
      });

      yield* circleChatClientMutators.send
        .effect({
          args: {
            teamId,
            id,
            eventId,
            createdAt,
            content,
            replyToMessageId,
            postId,
            postSubscriberId,
            uploadStaged,
            stagedUploads,
            queuedBehind,
          },
          ctx,
        })
        .pipe(withCircleChatHooks);

      if (staged) return;

      yield* completeChatMessageSend({
        ctx,
        teamId,
        messageId: id,
        postId: postId ?? null,
        replyToMessageId: replyToMessageId ?? null,
        content,
        createdAt,
        eventId,
        quoteCount,
      });
    }),
  ),
  publishStaged: defineServerEffectMutator(
    PublishStagedChatMessageServerArgsSchema,
    Effect.fn("circleChat.publishStaged.server")(function* ({ args, ctx }) {
      yield* publishStagedChatMessage({ ctx, ...args });
    }),
  ),
  dropStaged: defineServerEffectMutator(
    DropStagedChatMessageArgsSchema,
    Effect.fn("circleChat.dropStaged.server")(function* ({ args, ctx }) {
      yield* circleChatClientMutators.dropStaged.effect({ args, ctx }).pipe(withCircleChatHooks);
    }),
  ),
  markStagedFailed: defineServerEffectMutator(
    MarkStagedChatMessageFailedArgsSchema,
    Effect.fn("circleChat.markStagedFailed.server")(function* ({ args, ctx }) {
      yield* circleChatClientMutators.markStagedFailed
        .effect({ args, ctx })
        .pipe(withCircleChatHooks);
    }),
  ),
  markRead: defineServerEffectMutator(
    MarkChatReadArgsSchema,
    Effect.fn("circleChat.markRead.server")(function* ({ args: { teamId, ...restArgs }, ctx }) {
      const circle = yield* Effect.optionFromOptional(requireCircleChat({ teamId, ctx }));

      if (Option.isNone(circle)) return;

      const read = yield* circleChatClientMutators.markRead.effect({
        args: { teamId, ...restArgs },
        ctx,
      });
      const chatIds = yield* Effect.transposeMapOption(read.advancedTo, (readEntryId) =>
        markChatNotificationsReadThrough({
          memberId: ctx.memberId,
          teamId,
          readEntryId,
          caughtUp: read.caughtUp,
        }),
      );

      yield* schedulePushNotificationDismissals({
        ids: [...read.notificationIds, ...Array.flatten(Option.toArray(chatIds))],
        userId: ctx.userId,
      });
    }),
  ),
  setNotificationMode: defineServerEffectMutator(
    SetChatNotificationModeArgsSchema,
    Effect.fn("circleChat.setNotificationMode.server")(function* ({
      args: { teamId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });
      yield* circleChatClientMutators.setNotificationMode.effect({
        args: { teamId, ...restArgs },
        ctx,
      });
    }),
  ),
  moveMessages: defineServerEffectMutator(
    MoveMessagesArgsSchema,
    Effect.fn("circleChat.moveMessages.server")(function* ({
      args: { teamId, toPostId, correctionId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const moved = yield* circleChatClientMutators.moveMessages
        .effect({ args: { teamId, toPostId, correctionId, ...restArgs }, ctx })
        .pipe(withCircleChatHooks);

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: toPostId === null ? "unfile" : "move",
        movedMessageIds: moved.movedIds,
        conversationIds: [
          ...moved.fromPostIds,
          ...Option.toArray(Option.fromNullable(moved.toPostId)),
        ],
      });
      yield* scheduleAppMessageFiled({
        teamId,
        orgId: ctx.orgId,
        correctionId,
        refiled: moved.refiled,
      });
    }),
  ),
  startConversation: defineServerEffectMutator(
    StartConversationArgsSchema,
    Effect.fn("circleChat.startConversation.server")(function* ({
      args: { teamId, messageId, postId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* requireCircleChat({ teamId, ctx });

      const message = yield* tx.run(
        builder.teamMessageBoardPostComment.where("id", "=", messageId).one(),
      );

      const started = yield* circleChatClientMutators.startConversation
        .effect({ args: { teamId, messageId, postId, correctionId }, ctx })
        .pipe(withCircleChatHooks);

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "start_conversation",
        movedMessageIds: [messageId],
        conversationIds: [postId, ...Option.toArray(Option.fromNullable(message?.postId))],
      });
      yield* scheduleAppMessageFiled({
        teamId,
        orgId: ctx.orgId,
        correctionId,
        refiled: started.refiled,
      });
    }),
  ),
  mergeConversations: defineServerEffectMutator(
    MergeConversationsArgsSchema,
    Effect.fn("circleChat.mergeConversations.server")(function* ({
      args: { teamId, correctionId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const merged = yield* circleChatClientMutators.mergeConversations
        .effect({ args: { teamId, correctionId, ...restArgs }, ctx })
        .pipe(withCircleChatHooks);

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "merge",
        movedMessageIds: merged.movedIds,
        conversationIds: [merged.sourcePostId, merged.targetPostId],
      });
      yield* scheduleAppMessageFiled({
        teamId,
        orgId: ctx.orgId,
        correctionId,
        refiled: merged.refiled,
      });
    }),
  ),
  splitConversation: defineServerEffectMutator(
    SplitConversationArgsSchema,
    Effect.fn("circleChat.splitConversation.server")(function* ({
      args: { teamId, correctionId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const split = yield* circleChatClientMutators.splitConversation
        .effect({ args: { teamId, correctionId, ...restArgs }, ctx })
        .pipe(withCircleChatHooks);

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "split",
        movedMessageIds: split.movedIds,
        conversationIds: [...split.fromPostIds, split.newPostId],
      });
      yield* scheduleAppMessageFiled({
        teamId,
        orgId: ctx.orgId,
        correctionId,
        refiled: split.refiled,
      });
    }),
  ),
  renameConversation: defineServerEffectMutator(
    RenameConversationArgsSchema,
    Effect.fn("circleChat.renameConversation.server")(function* ({
      args: { teamId, postId, correctionId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });
      yield* circleChatClientMutators.renameConversation
        .effect({ args: { teamId, postId, correctionId, ...restArgs }, ctx })
        .pipe(withCircleChatHooks, withAppConversationUpdate({ teamId, postId, orgId: ctx.orgId }));
      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "rename",
        movedMessageIds: [],
        conversationIds: [postId],
      });
    }),
  ),
  setStatus: defineServerEffectMutator(
    SetConversationStatusArgsSchema,
    Effect.fn("circleChat.setStatus.server")(function* ({
      args: { teamId, correctionId, ...restArgs },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const change = yield* circleChatClientMutators.setStatus
        .effect({ args: { teamId, correctionId, ...restArgs }, ctx })
        .pipe(
          withCircleChatHooks,
          withAppConversationUpdate({ teamId, postId: restArgs.postId, orgId: ctx.orgId }),
        );

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "status_override",
        movedMessageIds: [],
        conversationIds: [],
      });
      yield* deferStatusChangeNotifications({
        teamId,
        postId: restArgs.postId,
        changeId: restArgs.changeId,
      }).pipe(Effect.when(() => change.applied));
    }),
  ),
  dismissAgreed: defineServerEffectMutator(
    DismissAgreedArgsSchema,
    Effect.fn("circleChat.dismissAgreed.server")(function* ({
      args: { teamId, postId, dismissedAt, correctionId },
      ctx,
    }) {
      const now = yield* Clock.currentTimeMillis;

      yield* requireCircleChat({ teamId, ctx });

      const change = yield* circleChatClientMutators.dismissAgreed
        .effect({
          args: { teamId, postId, dismissedAt: Math.min(dismissedAt, now), correctionId },
          ctx,
        })
        .pipe(withCircleChatHooks, withAppConversationUpdate({ teamId, postId, orgId: ctx.orgId }));

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "dismiss_agreed",
        movedMessageIds: [],
        conversationIds: [],
      });
      yield* deferStatusChangeNotifications({ teamId, postId, changeId: correctionId }).pipe(
        Effect.when(() => Option.exists(change, ({ applied }) => applied)),
      );
    }),
  ),
  confirmAgreed: defineServerEffectMutator(
    ConfirmAgreedArgsSchema,
    Effect.fn("circleChat.confirmAgreed.server")(function* ({
      args: { teamId, postId, decisionRunId, resultDecisionId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* requireCircleChat({ teamId, ctx });
      yield* findLockedAccessibleTeamById({ teamId, ctx, access: "member" });

      const card = yield* tx
        .run(builder.conversationCard.where("id", "=", postId).where("teamId", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const agreedMessageId = yield* Effect.transposeMapOption(
        Option.fromNullable(card.agreedMessageId),
        (messageId) =>
          tx.run(
            builder.teamMessageBoardPostComment
              .where("id", "=", messageId)
              .where("postId", "=", postId)
              .one(),
          ),
      ).pipe(
        Effect.map(Option.flatMap(Option.fromNullable)),
        Effect.map(Option.map(({ id }) => id)),
      );

      yield* decisionServerMutators.decide.effect({
        args: {
          postId,
          decisionRunId,
          resultDecisionId,
          anchorReplyId: Option.getOrNull(agreedMessageId),
          resolutionNote: null,
        },
        ctx,
      });
      yield* writeCorrection({
        id: correctionId,
        teamId,
        kind: "confirm_agreed",
        actorId: ctx.memberId,
        messageIds: Option.toArray(agreedMessageId),
        fromPostId: postId,
        toPostId: postId,
        fromPhase: card.phase,
        toPhase: null,
        fromStatusId: null,
        toStatusId: null,
        fromTitle: null,
        toTitle: null,
        agreedStatement: card.agreedStatement,
        fromStatusLabel: null,
        cardRevision: card.revision,
      });
      yield* scheduleAppConversationAgreed({
        teamId,
        orgId: ctx.orgId,
        postId,
        correctionId,
        statement: card.agreedStatement,
        sourceMessageIds: [...Option.toArray(agreedMessageId), ...card.agreedEvidenceMessageIds],
        revision: card.revision,
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("circle_chat_agreed_confirmed", {
          conversation_id: postId,
          decision_run_id: decisionRunId,
          has_agreed_message: Option.isSome(agreedMessageId),
        }),
      );
    }),
  ),
  reviewStatusProposal: defineServerEffectMutator(
    ReviewStatusProposalArgsSchema,
    Effect.fn("circleChat.reviewStatusProposal.server")(function* ({
      args: { teamId, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* requireCircleChat({ teamId, ctx });

      const reviewed = yield* circleChatClientMutators.reviewStatusProposal.effect({
        args: { teamId, ...restArgs },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("circle_chat_status_proposal_resolved", {
          status_id: reviewed.statusId,
          accepted: reviewed.accepted,
          phase: reviewed.phase,
        }),
      );
    }),
  ),
  createStatus: defineServerEffectMutator(
    CreateCircleStatusArgsSchema,
    Effect.fn("circleChat.createStatus.server")(function* ({ args: { teamId, ...restArgs }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* requireCircleChat({ teamId, ctx });

      const created = yield* circleChatClientMutators.createStatus.effect({
        args: { teamId, ...restArgs },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("circle_chat_custom_status_created", {
          status_id: created.statusId,
          phase: created.phase,
          has_icon: created.hasIcon,
        }),
      );
    }),
  ),
  renameStatus: defineServerEffectMutator(
    RenameCircleStatusArgsSchema,
    Effect.fn("circleChat.renameStatus.server")(function* ({ args: { teamId, ...restArgs }, ctx }) {
      yield* requireCircleChat({ teamId, ctx });
      yield* circleChatClientMutators.renameStatus.effect({ args: { teamId, ...restArgs }, ctx });
    }),
  ),
  removeStatus: defineServerEffectMutator(
    RemoveCircleStatusArgsSchema,
    Effect.fn("circleChat.removeStatus.server")(function* ({ args: { teamId, ...restArgs }, ctx }) {
      yield* requireCircleChat({ teamId, ctx });
      yield* circleChatClientMutators.removeStatus.effect({ args: { teamId, ...restArgs }, ctx });
    }),
  ),
  unmergeConversation: defineServerEffectMutator(
    UnmergeConversationArgsSchema,
    Effect.fn("circleChat.unmergeConversation.server")(function* ({
      args: { teamId, postId, mergeCorrectionId, correctionId },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const merge = yield* findMergeCorrection({
        correctionId: mergeCorrectionId,
        teamId,
        postId,
      }).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () =>
              Effect.fail(
                new InvalidArgumentException({
                  message: "That merge can't be undone",
                  argumentName: "mergeCorrectionId",
                }),
              ),
            onSome: Effect.succeed,
          }),
        ),
      );

      if (merge.machinePlacedSince) {
        return yield* new InvalidArgumentException({
          message: "New messages were filed into that conversation since the merge",
          argumentName: "mergeCorrectionId",
        });
      }

      const unmerged = yield* circleChatClientMutators.unmergeConversation
        .effect({
          args: {
            teamId,
            postId,
            mergeCorrectionId,
            messageIds: merge.messageIds,
            correctionId,
          },
          ctx,
        })
        .pipe(withCircleChatHooks);

      yield* deferCorrectionMade({
        ctx,
        teamId,
        correctionId,
        kind: "unmerge",
        movedMessageIds: unmerged.movedIds,
        conversationIds: [postId, unmerged.targetPostId],
      });
      yield* scheduleAppMessageFiled({
        teamId,
        orgId: ctx.orgId,
        correctionId,
        refiled: unmerged.refiled,
      });
    }),
  ),
  dismissProactive: defineServerEffectMutator(
    DismissProactiveArgsSchema,
    Effect.fn("circleChat.dismissProactive.server")(function* ({
      args: { teamId, ...restArgs },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* requireCircleChat({ teamId, ctx });

      const dismissed = yield* circleChatClientMutators.dismissProactive.effect({
        args: { teamId, ...restArgs },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("circle_chat_proactive_feedback", {
          proactive_id: dismissed.proactiveId,
          proactive_case: dismissed.kind,
          feedback: dismissed.feedback ?? "dismissed",
        })
        .pipe(
          defer,
          Effect.when(() => dismissed.dismissed || dismissed.feedback !== null),
        );
    }),
  ),
  startCall: defineServerEffectMutator(
    StartChatCallArgsSchema,
    Effect.fn("circleChat.startCall.server")(function* ({
      args: { teamId, entryId: rawEntryId, createdAt: rawCreatedAt, call },
      ctx,
    }) {
      yield* requireCircleChat({ teamId, ctx });

      const team = yield* findLockedAccessibleTeamById({ teamId, ctx, access: "member" });
      const { createdAt, eventId: entryId } = yield* clampEventArgs({
        eventId: rawEntryId,
        createdAt: rawCreatedAt,
        floorMs: ulidMs(teamHead(team).latestStreamEntryId),
      });
      const titleText = call.title ?? "";

      yield* createChatConversation({
        engaged: true,
        postId: call.postId,
        teamId,
        titleText,
        titleSource: titleText === "" ? "machine" : "person",
        authorId: ctx.memberId,
        createdAt,
        participantMemberIds: [ctx.memberId],
      });
      yield* createCallOnServer({ args: call, ctx, source: "app" });
      yield* insertStreamEntry({
        id: entryId,
        teamId,
        kind: "call",
        callId: call.callId,
        createdAt,
      });
      yield* defer(schedulePostSync(call.postId));
    }),
  ),
};
