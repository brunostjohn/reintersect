import { Array } from "effect";
import { defineScript } from "#script/index";
import { ACKS_AND_TURN_TAKING } from "./acksAndTurnTaking.ts";
import { ACTIVE_DRIFT } from "./activeDrift.ts";
import { CALL_MID_CONVERSATION } from "./callMidConversation.ts";
import { CORRECTION_STORM } from "./correctionStorm.ts";
import { CUSTOMER_RETURNS } from "./customerReturns.ts";
import { LAUNCH_WEEK_TANGLE } from "./launchWeekTangle.ts";
import { LONG_PASTE_AND_GALLERY } from "./pasteAndGallery.ts";
import { REOPENED_DECISION } from "./reopenedDecision.ts";
import { ROOM_QUESTIONS } from "./roomQuestions.ts";
import { RUN_TO_DONE } from "./runToDone.ts";
import { SAME_PEOPLE_NEARBY_TOPICS } from "./sameNearbyTopics.ts";
import { SMALLTALK_FRIDAY } from "./smalltalkFriday.ts";
import { STUCK_AGREED } from "./stuckAgreed.ts";
import { SAME_TOPIC_TWO_CIRCLES } from "./twoCircles.ts";
import { WAITING_ON_KAI } from "./waitingOnKai.ts";

export {
  ACKS_AND_TURN_TAKING,
  ACTIVE_DRIFT,
  CALL_MID_CONVERSATION,
  CORRECTION_STORM,
  CUSTOMER_RETURNS,
  LAUNCH_WEEK_TANGLE,
  LONG_PASTE_AND_GALLERY,
  REOPENED_DECISION,
  ROOM_QUESTIONS,
  RUN_TO_DONE,
  SAME_PEOPLE_NEARBY_TOPICS,
  SAME_TOPIC_TWO_CIRCLES,
  SMALLTALK_FRIDAY,
  STUCK_AGREED,
  WAITING_ON_KAI,
};

export const CORPUS_VERSION = "2026-10-22.5";

export const CORPUS_SOURCES = [
  LAUNCH_WEEK_TANGLE,
  ACKS_AND_TURN_TAKING,
  RUN_TO_DONE,
  SAME_PEOPLE_NEARBY_TOPICS,
  STUCK_AGREED,
  WAITING_ON_KAI,
  REOPENED_DECISION,
  SAME_TOPIC_TWO_CIRCLES,
  CALL_MID_CONVERSATION,
  SMALLTALK_FRIDAY,
  LONG_PASTE_AND_GALLERY,
  CORRECTION_STORM,
  ROOM_QUESTIONS,
  ACTIVE_DRIFT,
  CUSTOMER_RETURNS,
];

export const CORPUS = Array.map(CORPUS_SOURCES, (source) => defineScript(source));

export const CORPUS_IDS = Array.map(CORPUS, ({ id }) => id);

export const corpusById = (id: string) => Array.findFirst(CORPUS, (script) => script.id === id);
