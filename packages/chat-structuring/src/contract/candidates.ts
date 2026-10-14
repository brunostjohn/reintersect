import { Array, Option, Schema } from "effect";
import { ConversationCardSchema } from "./card.ts";
import { NEW_CONVERSATION } from "./primitives.ts";

const NEW_PREFIX = `${NEW_CONVERSATION}:`;

export const CANDIDATE_CARDS_MAX = 20;

export const RETRIEVED_CARDS_MAX = 6;

export const CandidateSourceSchema = Schema.Literal("live", "retrieved");

export const CandidateCardSchema = Schema.Struct({
  ...ConversationCardSchema.fields,
  candidateSource: CandidateSourceSchema,
  retrievalRank: Schema.optionalWith(Schema.Int.pipe(Schema.nonNegative()), { exact: true }),
}).pipe(
  Schema.filter(
    ({ candidateSource, retrievalRank }) =>
      (candidateSource === "retrieved") === (retrievalRank !== undefined) ||
      "a retrieved card carries a retrievalRank and a live card carries none",
  ),
);

export const CandidateCardsSchema = Schema.Array(CandidateCardSchema).pipe(
  Schema.maxItems(CANDIDATE_CARDS_MAX),
  Schema.filter(
    (cards) =>
      Array.filter(cards, ({ candidateSource }) => candidateSource === "retrieved").length <=
        RETRIEVED_CARDS_MAX || `at most ${RETRIEVED_CARDS_MAX} retrieved cards`,
  ),
);

export const newConversationRef = (key: string | number) => `${NEW_PREFIX}${key}`;

export const newConversationKey = (conversation: string) =>
  Option.liftPredicate(conversation, (value) => value.startsWith(NEW_PREFIX)).pipe(
    Option.map((value) => value.slice(NEW_PREFIX.length)),
  );

export type CandidateSource = typeof CandidateSourceSchema.Type;
export type CandidateCard = typeof CandidateCardSchema.Type;
