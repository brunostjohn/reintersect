import type { CircleStatusIcon } from "@reintersect/effect/schema";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, Predicate, String } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { AlreadyExistsException, InvalidArgumentException } from "#effect/errors";
import { lockWritableCircle } from "#mutations/circleChat/access";
import {
  CreateCircleStatusArgsSchema,
  DismissProactiveArgsSchema,
  RemoveCircleStatusArgsSchema,
  RenameCircleStatusArgsSchema,
  ReviewStatusProposalArgsSchema,
} from "#mutations/circleChat/schemas";
import { logProactiveFeedback, recordCorrection } from "#mutations/circleChat/serverHooks";

interface CircleStatusOptions {
  readonly teamId: string;
  readonly statusId: string;
}

const findCircleStatus = Effect.fn("circleChat.findCircleStatus.client")(function* ({
  teamId,
  statusId,
}: CircleStatusOptions) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(builder.circleStatus.where("id", "=", statusId).where("teamId", "=", teamId).one())
    .pipe(Effect.andThen(Option.fromNullable));
});

const iconUpdate = (icon: CircleStatusIcon | null | undefined) =>
  icon === undefined ? {} : { icon };

const sameLabel = (left: string, right: string) =>
  String.toLowerCase(left) === String.toLowerCase(right);

export const circleChatStatusMutators = {
  createStatus: defineEffectMutator(
    CreateCircleStatusArgsSchema,
    Effect.fn("circleChat.createStatus.client")(function* ({
      args: { teamId, id, phase, label, icon },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const statuses = yield* tx.run(
        builder.circleStatus.where("teamId", "=", teamId).where("state", "!=", "removed"),
      );

      if (
        Array.some(
          statuses,
          (status) => status.state === "active" && sameLabel(status.label, label),
        )
      ) {
        return yield* new AlreadyExistsException({
          message: "This circle already has a status with that name",
          entityName: "circleStatus",
        });
      }

      yield* tx.mutate.circleStatus.insert({
        id,
        teamId,
        phase,
        label,
        icon: icon ?? null,
        state: "active",
        examplePostIds: [],
        position: Array.reduce(statuses, 0, (next, { position }) => Math.max(next, position + 1)),
        reviewedByMemberId: ctx.memberId,
        reviewedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      return { teamId, statusId: id, phase, hasIcon: Predicate.isNotNullable(icon) };
    }),
  ),
  reviewStatusProposal: defineEffectMutator(
    ReviewStatusProposalArgsSchema,
    Effect.fn("circleChat.reviewStatusProposal.client")(function* ({
      args: { teamId, statusId, accept, icon },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "admin" });

      const status = yield* findCircleStatus({ teamId, statusId });

      if (status.state !== "proposed") {
        return yield* new InvalidArgumentException({
          message: "That status was already reviewed",
          argumentName: "statusId",
        });
      }

      yield* tx.mutate.circleStatus.update({
        id: statusId,
        state: accept ? "active" : "dismissed",
        reviewedByMemberId: ctx.memberId,
        reviewedAt: now,
        updatedAt: now,
        ...iconUpdate(accept ? icon : undefined),
      });

      return { teamId, statusId, accepted: accept, phase: status.phase };
    }),
  ),
  renameStatus: defineEffectMutator(
    RenameCircleStatusArgsSchema,
    Effect.fn("circleChat.renameStatus.client")(function* ({
      args: { teamId, statusId, label, icon },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const status = yield* findCircleStatus({ teamId, statusId });

      if (status.state === "removed" || status.state === "dismissed") {
        return yield* new InvalidArgumentException({
          message: "That status isn't in use",
          argumentName: "statusId",
        });
      }

      yield* tx.mutate.circleStatus.update({
        id: statusId,
        label,
        updatedAt: now,
        ...iconUpdate(icon),
      });
    }),
  ),
  removeStatus: defineEffectMutator(
    RemoveCircleStatusArgsSchema,
    Effect.fn("circleChat.removeStatus.client")(function* ({ args: { teamId, statusId }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const status = yield* findCircleStatus({ teamId, statusId });
      const cards = yield* tx.run(
        builder.conversationCard
          .where("teamId", "=", teamId)
          .where("circleStatusId", "=", statusId),
      );

      yield* tx.mutate.circleStatus.update({ id: statusId, state: "removed", updatedAt: now });
      yield* Effect.forEach(
        cards,
        (card) =>
          Effect.all(
            [
              tx.mutate.conversationCard.update({
                id: card.id,
                circleStatusId: null,
                updatedAt: now,
              }),
              recordCorrection({
                id: deterministicUlid(status.createdAt, `remove-status:${statusId}:${card.id}`),
                teamId,
                kind: "remove_status",
                actorId: ctx.memberId,
                fromPostId: card.id,
                toPostId: card.id,
                fromPhase: card.phase,
                toPhase: card.phase,
                fromStatusId: statusId,
                fromStatusLabel: status.label,
                cardRevision: card.revision,
              }),
            ],
            { discard: true },
          ),
        { discard: true },
      );

      return { teamId, statusId, clearedCards: Array.length(cards) };
    }),
  ),
  dismissProactive: defineEffectMutator(
    DismissProactiveArgsSchema,
    Effect.fn("circleChat.dismissProactive.client")(function* ({
      args: { teamId, proactiveId, feedback, dismiss = true },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockWritableCircle({ teamId, ctx, access: "member" });

      const proactive = yield* tx
        .run(
          builder.proactiveMessage.where("id", "=", proactiveId).where("teamId", "=", teamId).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const feedbackFields = Option.match(Option.fromNullable(feedback), {
        onNone: () => ({}),
        onSome: (value) => ({ feedback: value, feedbackAt: now, feedbackByMemberId: ctx.memberId }),
      });
      const dismissalFields = dismiss
        ? {
            dismissedAt: proactive.dismissedAt ?? now,
            dismissedByMemberId: proactive.dismissedByMemberId ?? ctx.memberId,
          }
        : {};

      yield* tx.mutate.proactiveMessage.update({
        id: proactive.id,
        ...dismissalFields,
        ...feedbackFields,
      });
      yield* logProactiveFeedback({
        teamId,
        proactiveId: proactive.id,
        messageId: proactive.messageId,
        kind: proactive.kind,
        postId: proactive.postId ?? null,
        memberId: ctx.memberId,
        feedback: feedback ?? null,
        dismissed: dismiss,
      }).pipe(Effect.when(() => dismiss || feedback !== undefined));

      return {
        teamId,
        proactiveId,
        kind: proactive.kind,
        feedback: feedback ?? null,
        dismissed: dismiss,
      };
    }),
  ),
};
