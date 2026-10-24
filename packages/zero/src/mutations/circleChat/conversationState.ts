import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { lockCirclePost, lockWritableCircle } from "#mutations/circleChat/access";
import { recordPhaseChange } from "#mutations/circleChat/phase";
import {
  ConfirmAgreedArgsSchema,
  DismissAgreedArgsSchema,
  RenameConversationArgsSchema,
  SetConversationStatusArgsSchema,
} from "#mutations/circleChat/schemas";
import { recordCorrection } from "#mutations/circleChat/serverHooks";
import { conversationTitleDocument } from "#mutations/circleChat/surface";
import { conversationNudgeClientMutators } from "#mutations/conversationNudges";
import { decisionClientMutators } from "#mutations/decision";

export const circleChatConversationStateMutators = {
  renameConversation: defineEffectMutator(
    RenameConversationArgsSchema,
    Effect.fn("circleChat.renameConversation.client")(function* ({
      args: { teamId, postId, title, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });
      yield* lockCirclePost(teamId, postId);

      const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

      yield* tx.mutate.teamMessageBoardPost.update({
        id: postId,
        title: conversationTitleDocument(title),
        updatedAt: now,
      });
      yield* tx.mutate.conversationCard
        .update({ id: postId, titleText: title, titleSource: "person", updatedAt: now })
        .pipe(Effect.when(() => card !== undefined));
      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "rename",
        actorId: ctx.memberId,
        fromPostId: postId,
        toPostId: postId,
        fromTitle: card?.titleText ?? null,
        toTitle: title,
        cardRevision: card?.revision ?? null,
      });
    }),
  ),
  setStatus: defineEffectMutator(
    SetConversationStatusArgsSchema,
    Effect.fn("circleChat.setStatus.client")(function* ({
      args: { teamId, postId, phase, circleStatusId, changeId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });
      yield* lockCirclePost(teamId, postId);

      const card = yield* tx
        .run(builder.conversationCard.where("id", "=", postId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const change = yield* recordPhaseChange({
        postId,
        toPhase: phase,
        circleStatusId,
        source: "person",
        cause: "person",
        actorMemberId: ctx.memberId,
        changeId,
        evidenceAt: now,
      });

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "status_override",
        actorId: ctx.memberId,
        fromPostId: postId,
        toPostId: postId,
        fromPhase: change.fromPhase,
        toPhase: change.toPhase,
        fromStatusId: change.fromStatusId,
        toStatusId: change.toStatusId,
        cardRevision: card.revision,
      });

      return change;
    }),
  ),
  dismissAgreed: defineEffectMutator(
    DismissAgreedArgsSchema,
    Effect.fn("circleChat.dismissAgreed.client")(function* ({
      args: { teamId, postId, dismissedAt, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });
      yield* lockCirclePost(teamId, postId);

      const card = yield* tx.run(builder.conversationCard.where("id", "=", postId).one());

      yield* conversationNudgeClientMutators.dismiss.effect({
        args: { postId, nudge: "agreed", dismissedAt },
        ctx,
      });

      const change = yield* recordPhaseChange({
        postId,
        toPhase: "discussing",
        source: "person",
        cause: "person",
        actorMemberId: ctx.memberId,
        changeId: correctionId,
        evidenceAt: now,
      }).pipe(Effect.when(() => card?.phase === "agreed"));

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "dismiss_agreed",
        actorId: ctx.memberId,
        messageIds: Array.dedupe([
          ...Option.toArray(Option.fromNullable(card?.agreedMessageId)),
          ...(card?.agreedEvidenceMessageIds ?? []),
        ]),
        fromPostId: postId,
        toPostId: postId,
        fromPhase: card?.phase ?? null,
        agreedStatement: card?.agreedStatement ?? null,
        cardRevision: card?.revision ?? null,
      });

      return change;
    }),
  ),
  confirmAgreed: defineEffectMutator(
    ConfirmAgreedArgsSchema,
    Effect.fn("circleChat.confirmAgreed.client")(function* ({
      args: { teamId, postId, decisionRunId, resultDecisionId, correctionId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const card = yield* tx
        .run(builder.conversationCard.where("id", "=", postId).where("teamId", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const agreedMessage = yield* Effect.transposeMapOption(
        Option.fromNullable(card.agreedMessageId),
        (messageId) =>
          tx.run(
            builder.teamMessageBoardPostComment
              .where("id", "=", messageId)
              .where("postId", "=", postId)
              .one(),
          ),
      ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
      const anchorReplyId = Option.getOrNull(Option.map(agreedMessage, ({ id }) => id));
      const decided = yield* decisionClientMutators.decide.effect({
        args: { postId, decisionRunId, resultDecisionId, anchorReplyId, resolutionNote: null },
        ctx,
      });

      yield* recordCorrection({
        id: correctionId,
        teamId,
        kind: "confirm_agreed",
        actorId: ctx.memberId,
        messageIds: Option.toArray(Option.fromNullable(anchorReplyId)),
        fromPostId: postId,
        toPostId: postId,
        fromPhase: card.phase,
        agreedStatement: card.agreedStatement,
        cardRevision: card.revision,
      });

      return { ...decided, postId, anchorReplyId };
    }),
  ),
};
