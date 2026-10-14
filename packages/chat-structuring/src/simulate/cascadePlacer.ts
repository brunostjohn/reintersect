import type { ChatMessage, ConversationCard } from "#contract/index";
import type { MessageLabel } from "#rules/index";
import type { IdfTable, ScorerThresholds, ScorerWeights, TermVector } from "#scorer/index";
import type { PlacementRequest, Retriever, SimilarityFactory } from "./types.ts";
import { Array, Effect, Option, pipe, Record } from "effect";
import { modelText, SMALLTALK } from "#contract/index";
import {
  cardDocument,
  cosine,
  retrieveDormant,
  runCascade,
  tfidfSimilarity,
  tfidfVector,
  tokenize,
} from "#scorer/index";

export const labelledDocuments = (
  stream: ReadonlyArray<ChatMessage>,
  labels: ReadonlyMap<string, MessageLabel>,
) =>
  pipe(
    Array.filterMap(stream, (message) =>
      pipe(
        Option.fromNullable(labels.get(message.id)),
        Option.filter(({ conversation }) => conversation !== SMALLTALK),
        Option.map(({ conversation }) => [conversation, message.text] as const),
      ),
    ),
    Array.groupBy(([conversation]) => conversation),
    Record.map((entries) =>
      Array.join(
        Array.map(entries, ([, text]) => text),
        "\n",
      ),
    ),
    Record.toEntries,
    (entries) => new Map(entries),
  );

export const tfidfFactory =
  (idf: IdfTable): SimilarityFactory =>
  ({ cards, stream, labels }) =>
    tfidfSimilarity({ idf, cards, documents: labelledDocuments(stream, labels) });

const cardRevision = ({ id, lastActivityAt, messageCount }: ConversationCard) =>
  `${id}\u0000${lastActivityAt}\u0000${messageCount}`;

export const tfidfRetriever = (idf: IdfTable): Retriever => {
  const vectors = new Map<string, TermVector>();
  const vectorOf = (card: ConversationCard) => {
    const revision = cardRevision(card);

    return Option.getOrElse(Option.fromNullable(vectors.get(revision)), () => {
      const vector = tfidfVector(idf, tokenize(cardDocument(card), card.references));

      vectors.set(revision, vector);

      return vector;
    });
  };

  return ({ targets, dormant }) => {
    const messageVectors = new Map(
      Array.map(
        targets,
        (message) =>
          [message.id, tfidfVector(idf, tokenize(modelText(message), message.references))] as const,
      ),
    );

    return retrieveDormant({
      targets,
      dormant,
      similarity: (message, card) =>
        Option.match(Option.fromNullable(messageVectors.get(message.id)), {
          onNone: () => 0,
          onSome: (vector) => cosine(vector, vectorOf(card)),
        }),
    });
  };
};

export interface CascadePlacerOptions {
  readonly similarity: SimilarityFactory;
  readonly weights?: ScorerWeights;
  readonly thresholds?: ScorerThresholds;
}

export const cascadePlacer =
  ({ similarity, weights, thresholds }: CascadePlacerOptions) =>
  (request: PlacementRequest) =>
    Effect.sync(() => {
      const { placements, escalated, scored } = runCascade({
        batchId: request.batchId,
        targets: request.targets,
        stream: request.stream,
        cards: request.cards,
        labels: request.labels,
        anchors: request.anchors,
        similarity: similarity({
          cards: request.cards,
          stream: request.stream,
          labels: request.labels,
        }),
        mode: request.pass === "recheck" ? "firm" : "all",
        fallback: request.pass === "place" ? "escalate" : "bestGuess",
        ...(weights === undefined ? {} : { weights }),
        ...(thresholds === undefined ? {} : { thresholds }),
      });

      return { placements, escalated, scored };
    });
