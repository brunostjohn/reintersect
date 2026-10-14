import type { SearchAnswer, SearchAnswerCitation } from "@reintersect/backend/schema";
import type { SearchAnswerState } from "./useSearchAnswer.svelte";
import { Match } from "effect";
import { analytics } from "$lib/analytics";
import { isCallSource } from "$lib/memory/callSource";

export const ANSWER_RETRY_ITEM = "answer:retry";

export const ANSWER_PROSE_ITEM = "answer:prose";

export interface PositionedCitation<C extends SearchAnswerCitation = SearchAnswerCitation> {
  readonly citation: C;
  readonly position: number;
}

export interface AnswerItemsOptions {
  readonly answer: SearchAnswer | null;
  readonly state: SearchAnswerState;
}

interface CitationOpenOptions extends PositionedCitation {
  readonly query: string;
}

export const citationKey = (citation: SearchAnswerCitation) =>
  Match.value(citation).pipe(
    Match.when({ kind: "memory" }, ({ memoryId }) => `memory:${memoryId}`),
    Match.when({ kind: "decision" }, ({ decisionId }) => `decision:${decisionId}`),
    Match.when({ kind: "link" }, ({ connectorResourceId }) => `link:${connectorResourceId}`),
    Match.when({ kind: "conversation" }, ({ conversationId }) => `post:${conversationId}`),
    Match.exhaustive,
  );

export const answerItemValue = (citation: SearchAnswerCitation) =>
  `answer:${citationKey(citation)}`;

const opensSomewhere = (citation: SearchAnswerCitation) =>
  citation.kind !== "memory" || citation.permalink !== null;

export const answerItemValues = ({ answer, state }: AnswerItemsOptions) => {
  if (state === "error") return [ANSWER_RETRY_ITEM];
  if (state !== "populated" || answer === null) return [];

  return [ANSWER_PROSE_ITEM, ...answer.citations.filter(opensSomewhere).map(answerItemValue)];
};

export const isCallCitation = (citation: SearchAnswerCitation) =>
  Match.value(citation).pipe(
    Match.when({ kind: "memory" }, ({ permalink, sourceKind }) =>
      isCallSource({ permalink, sourceKind }),
    ),
    Match.when({ kind: "conversation" }, ({ conversationKind }) => conversationKind === "call"),
    Match.orElse(() => false),
  );

export const captureCitationOpen = ({ citation, position, query }: CitationOpenOptions) =>
  analytics.capture("search_answer_clicked", {
    citation_kind: isCallCitation(citation) ? "call" : citation.kind,
    position,
    query_length: query.length,
    search_surface: "palette",
  });
