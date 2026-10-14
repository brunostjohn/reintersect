import type { ChatMessage, ConversationCard } from "#contract/index";
import type { IdfTable, TermVector } from "./tfidf.ts";
import type { SimilarityModel } from "./types.ts";
import { Array, Option, pipe } from "effect";
import { modelText } from "#contract/index";
import { cosine, tfidfVector, tokenize } from "./tfidf.ts";

export const cardDocument = (card: ConversationCard) =>
  Array.join([card.title, card.line, ...Array.map(card.lastMessages, modelText)], "\n");

export interface TfidfSimilarityOptions {
  readonly idf: IdfTable;
  readonly cards: ReadonlyArray<ConversationCard>;
  readonly documents?: ReadonlyMap<string, string>;
}

export const tfidfSimilarity = ({
  idf,
  cards,
  documents = new Map(),
}: TfidfSimilarityOptions): SimilarityModel => {
  const messageVector = (message: ChatMessage) =>
    tfidfVector(idf, tokenize(modelText(message), message.references));
  const cardVector = (card: ConversationCard) =>
    tfidfVector(
      idf,
      tokenize(`${cardDocument(card)}\n${documents.get(card.id) ?? ""}`, card.references),
    );
  const vectors: ReadonlyMap<string, TermVector> = new Map(
    Array.map(cards, (card) => [card.id, cardVector(card)] as const),
  );
  const vectorOf = (card: ConversationCard) =>
    Option.getOrElse(Option.fromNullable(vectors.get(card.id)), () => cardVector(card));
  const toCard = (message: ChatMessage, card: ConversationCard) =>
    cosine(messageVector(message), vectorOf(card));

  return {
    card: toCard,
    lexical: toCard,
    last: (message, card) =>
      pipe(
        Array.last(card.lastMessages),
        Option.match({
          onNone: () => 0,
          onSome: (last) => cosine(messageVector(message), messageVector(last)),
        }),
      ),
    message: (message, other) => cosine(messageVector(message), messageVector(other)),
  };
};
