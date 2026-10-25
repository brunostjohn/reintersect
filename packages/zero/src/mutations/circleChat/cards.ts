import type { LiveSchema, ReadonlyJSONValue, Row } from "@reintersect/database/zero";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Option, Schema, String } from "effect";
import { builder } from "#builder";
import { type CardUpdate, OpenQuestionsSchema } from "#mutations/circleChat/schemas";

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

const sameOpenQuestions = (current: ReadonlyJSONValue, next: typeof OpenQuestionsSchema.Type) =>
  Option.exists(Schema.decodeUnknownOption(OpenQuestionsSchema)(current), (decoded) =>
    Schema.equivalence(OpenQuestionsSchema)(decoded, next),
  );

interface CardUnchangedOptions {
  readonly card: Row<LiveSchema["tables"]["conversationCard"]>;
  readonly update: CardUpdate;
  readonly machineTitle: Option.Option<string>;
}

const cardUnchanged = ({ card, update, machineTitle }: CardUnchangedOptions) =>
  Option.isNone(agreementOf(update)) &&
  !Option.exists(machineTitle, (titleText) => titleText !== card.titleText) &&
  (update.whereStands === undefined || update.whereStands === card.whereStands) &&
  (update.lineShown === undefined || update.lineShown === card.lineShown) &&
  (update.openQuestions === undefined ||
    sameOpenQuestions(card.openQuestions, update.openQuestions)) &&
  (update.engaged === undefined || card.engaged);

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

  if (cardUnchanged({ card: current, update, machineTitle })) {
    return { applied: false, agreement: Option.none<CardAgreement>() };
  }

  yield* tx.mutate.conversationCard.update({
    id: current.id,
    revision: update.revision,
    titleText: Option.getOrUndefined(machineTitle),
    whereStands: update.whereStands,
    lineShown: update.lineShown,
    openQuestions: update.openQuestions,
    engaged: update.engaged,
    updatedAt: now,
  });
  yield* Effect.transposeMapOption(
    Option.filter(machineTitle, (titleText) => titleText !== current.titleText),
    (titleText) =>
      tx.mutate.teamMessageBoardPost.update({ id: current.id, aiGeneratedTitle: titleText }),
  );

  return { applied: true, agreement: agreementOf(update) };
});

interface TitleUntitledConversationOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly titleText: string;
}

export const titleUntitledConversation = Effect.fn("circleChat.titleUntitledConversation")(
  function* ({ teamId, postId, titleText }: TitleUntitledConversationOptions) {
    const tx = yield* TransactionService;
    const now = yield* Clock.currentTimeMillis;

    const card = yield* tx
      .run(
        builder.conversationCard
          .where("id", "=", postId)
          .where("teamId", "=", teamId)
          .whereExists("post", (post) => post.where("mergedIntoPostId", "IS", null))
          .one(),
      )
      .pipe(Effect.map(Option.fromNullable));
    const untitled = Option.exists(
      card,
      (current) =>
        current.titleSource === "machine" && String.isEmpty(String.trim(current.titleText)),
    );

    if (!untitled) return false;

    yield* tx.mutate.conversationCard.update({ id: postId, titleText, updatedAt: now });
    yield* tx.mutate.teamMessageBoardPost.update({ id: postId, aiGeneratedTitle: titleText });

    return true;
  },
);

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
