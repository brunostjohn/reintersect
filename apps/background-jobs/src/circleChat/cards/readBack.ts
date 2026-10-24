import type { Prisma } from "@reintersect/database";
import type { CardUpdate } from "@reintersect/zero/mutations";
import { OpenQuestionsSchema } from "@reintersect/zero/mutations";
import { Option, Schema } from "effect";

export const CARD_READ_BACK_SELECT = {
  revision: true,
  titleSource: true,
  titleText: true,
  whereStands: true,
  lineShown: true,
  openQuestions: true,
  engaged: true,
} satisfies Prisma.ConversationCardSelect;

export type CardReadBack = Prisma.ConversationCardGetPayload<{
  select: typeof CARD_READ_BACK_SELECT;
}>;

const sameOpenQuestions = (current: unknown, next: typeof OpenQuestionsSchema.Type) =>
  Option.exists(Schema.decodeUnknownOption(OpenQuestionsSchema)(current), (decoded) =>
    Schema.equivalence(OpenQuestionsSchema)(decoded, next),
  );

const cardMatchesUpdate = (card: CardReadBack, update: CardUpdate) => {
  const machineTitle = Option.fromNullable(update.titleText).pipe(
    Option.filter((titleText) => titleText !== "" && card.titleSource === "machine"),
  );

  return (
    Option.isNone(Option.fromNullable(update.agreedStatement)) &&
    !Option.exists(machineTitle, (titleText) => titleText !== card.titleText) &&
    (update.whereStands === undefined || update.whereStands === card.whereStands) &&
    (update.lineShown === undefined || update.lineShown === card.lineShown) &&
    (update.openQuestions === undefined ||
      sameOpenQuestions(card.openQuestions, update.openQuestions)) &&
    (update.engaged === undefined || card.engaged)
  );
};

export const cardUpdateLanded = (card: Option.Option<CardReadBack>, update: CardUpdate) =>
  Option.exists(card, (row) => row.revision === update.revision || cardMatchesUpdate(row, update));
