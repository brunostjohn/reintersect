import type { AmbientWindow } from "#evals/structuring/ambient/types";
import { CALL_MID_CONVERSATION_WINDOWS } from "#evals/structuring/ambient/windows/callMidConversation";
import { CHECKOUT_INCIDENT_WINDOWS } from "#evals/structuring/ambient/windows/checkoutIncident";
import { REOPENED_ACROSS_CIRCLES_WINDOWS } from "#evals/structuring/ambient/windows/reopenedAcrossCircles";
import { REOPENED_DECISION_WINDOWS } from "#evals/structuring/ambient/windows/reopenedDecision";
import { ROOM_QUESTION_WINDOWS } from "#evals/structuring/ambient/windows/roomQuestions";
import { STEP_THREE_DROPOFF_WINDOWS } from "#evals/structuring/ambient/windows/stepThreeDropoff";
import { TWO_CIRCLES_WINDOWS } from "#evals/structuring/ambient/windows/twoCircles";
import { WAITING_ON_KAI_WINDOWS } from "#evals/structuring/ambient/windows/waitingOnKai";

export const AMBIENT_WINDOWS_VERSION = "2026-10-22.1";

export const AMBIENT_WINDOWS: ReadonlyArray<AmbientWindow> = [
  ...WAITING_ON_KAI_WINDOWS,
  ...REOPENED_DECISION_WINDOWS,
  ...TWO_CIRCLES_WINDOWS,
  ...CALL_MID_CONVERSATION_WINDOWS,
  ...ROOM_QUESTION_WINDOWS,
  ...STEP_THREE_DROPOFF_WINDOWS,
  ...CHECKOUT_INCIDENT_WINDOWS,
  ...REOPENED_ACROSS_CIRCLES_WINDOWS,
];
