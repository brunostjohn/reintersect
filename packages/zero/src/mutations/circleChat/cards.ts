import type { CardUpdate } from "#mutations/circleChat/schemas";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option } from "effect";
import { builder } from "#builder";

interface ApplyCardUpdateOptions {
  readonly teamId: string;
  readonly update: CardUpdate;
}

export interface CardAgreement {
  readonly postId: string;
  readonly agreedStatement: string | null;
  readonly agreedMessageId: string | null;
  readonly agreedEvidenceMessageIds: ReadonlyArray<string>;
  readonly agreedProposalScore: number | null;
}

const agreementOf = (update: CardUpdate) =>
  Option.map(
    Option.fromNullable(update.agreedStatement),
    (agreedStatement): CardAgreement => ({
      postId: update.postId,
      agreedStatement,
      agreedMessageId: update.agreedMessageId ?? null,
      agreedEvidenceMessageIds: update.agreedEvidenceMessageIds ?? [],
      agreedProposalScore: update.agreedProposalScore ?? null,
    }),
  );

export const applyCardUpdate = Effect.fn("circleChat.applyCardUpdate")(function* ({
  teamId,
  update,
}: ApplyCardUpdateOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx
    .run(
      builder.conversationCard.where("id", "=", update.postId).where("teamId", "=", teamId).one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(card) || update.revision <= card.value.revision) {
    return { applied: false, agreement: Option.none<CardAgreement>() };
  }

  const current = card.value;
  const machineTitle = Option.fromNullable(update.titleText).pipe(
    Option.filter((titleText) => titleText !== "" && current.titleSource === "machine"),
  );

  yield* tx.mutate.conversationCard.update({
    id: current.id,
    revision: update.revision,
    titleText: Option.getOrUndefined(machineTitle),
    whereStands: update.whereStands,
    openQuestions: update.openQuestions,
    updatedAt: now,
  });
  yield* Effect.transposeMapOption(machineTitle, (titleText) =>
    tx.mutate.teamMessageBoardPost.update({ id: current.id, aiGeneratedTitle: titleText }),
  );

  return { applied: true, agreement: agreementOf(update) };
});

export interface PhaseChangeOutcome {
  readonly gated: boolean;
}

interface RecordAgreementOptions {
  readonly agreement: CardAgreement;
  readonly phaseChange: Option.Option<PhaseChangeOutcome>;
}

export const recordAgreement = Effect.fn("circleChat.recordAgreement")(function* ({
  agreement,
  phaseChange,
}: RecordAgreementOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  const card = yield* tx
    .run(builder.conversationCard.where("id", "=", agreement.postId).one())
    .pipe(Effect.map(Option.fromNullable));
  const holds = Option.exists(card, ({ phase }) => phase === "agreed" || phase === "waiting");

  if (Option.isNone(card) || !holds || Option.exists(phaseChange, ({ gated }) => gated)) {
    return false;
  }

  yield* tx.mutate.conversationCard.update({
    id: card.value.id,
    agreedStatement: agreement.agreedStatement,
    agreedMessageId: agreement.agreedMessageId,
    agreedEvidenceMessageIds: Array.fromIterable(agreement.agreedEvidenceMessageIds),
    agreedProposalScore: agreement.agreedProposalScore,
    updatedAt: now,
  });

  return true;
});
