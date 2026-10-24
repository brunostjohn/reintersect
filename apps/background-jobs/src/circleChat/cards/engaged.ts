import type { Act } from "@reintersect/chat-structuring/contract";
import type { ConversationPhase } from "@reintersect/effect/schema";
import { hasAnyAct } from "@reintersect/chat-structuring/status";
import { ENGAGED_PHASES } from "@reintersect/effect/schema";
import { Array } from "effect";

export const ENGAGING_ACTS: ReadonlyArray<Act> = [
  "question",
  "proposal",
  "request",
  "disagreement",
  "commitment",
  "agreement",
];

export const ENGAGED_AUTHORS_MIN = 2;

export const ENGAGED_MESSAGES_MIN = 4;

export interface EngagementFacts {
  readonly acts: ReadonlyArray<Act>;
  readonly authorIds: ReadonlyArray<string>;
  readonly personMessageCount: number;
  readonly phases: ReadonlyArray<ConversationPhase>;
  readonly setByPerson: boolean;
}

export const engagedNow = ({
  acts,
  authorIds,
  personMessageCount,
  phases,
  setByPerson,
}: EngagementFacts) =>
  setByPerson ||
  hasAnyAct({ acts }, ENGAGING_ACTS) ||
  (Array.dedupe(authorIds).length >= ENGAGED_AUTHORS_MIN &&
    personMessageCount >= ENGAGED_MESSAGES_MIN) ||
  Array.some(phases, (phase) => Array.contains(ENGAGED_PHASES, phase));
