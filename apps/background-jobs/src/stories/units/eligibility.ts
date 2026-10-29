import type { AgentConversationPurpose } from "@reintersect/database/generatedClient";
import type { DmWindow } from "./dmWindow.ts";
import type { DmPairMembers, StoryUnitIneligibleReason } from "./types.ts";
import { Array, Number } from "effect";
import { nonGreetingWordCount } from "./dmWindow.ts";
import { StoryUnitEligibility } from "./types.ts";

export const DM_WINDOW_MIN_MESSAGES = 2;

export const DM_WINDOW_MIN_WORDS = 12;

export interface ConversationEligibilityFacts {
  readonly merged: boolean;
}

export interface CallEligibilityFacts {
  readonly summarized: boolean;
}

export interface AgentChatEligibilityFacts {
  readonly deleted: boolean;
  readonly purpose: AgentConversationPurpose;
  readonly answered: boolean;
}

export interface CodingSessionEligibilityFacts {
  readonly prompted: boolean;
  readonly answered: boolean;
}

const eligibleWhen = (eligible: boolean, reason: StoryUnitIneligibleReason) =>
  eligible ? StoryUnitEligibility.Eligible() : StoryUnitEligibility.Ineligible({ reason });

export const conversationEligibility = ({ merged }: ConversationEligibilityFacts) =>
  eligibleWhen(!merged, "mergedConversation");

export const callEligibility = ({ summarized }: CallEligibilityFacts) =>
  eligibleWhen(summarized, "noSummary");

export const dmWindowEligibility = (window: DmWindow, pair: DmPairMembers) => {
  const counted = Array.map(window.messages, ({ authorId, text }) => ({
    authorId,
    words: nonGreetingWordCount(text),
  }));
  const said = (memberId: string) =>
    Array.some(counted, ({ authorId, words }) => authorId === memberId && words > 0);
  const totalWords = Number.sumAll(Array.map(counted, ({ words }) => words));

  if (window.messages.length < DM_WINDOW_MIN_MESSAGES) {
    return StoryUnitEligibility.Ineligible({ reason: "fewMessages" });
  }

  if (!Array.every([pair.memberAId, pair.memberBId], said)) {
    return StoryUnitEligibility.Ineligible({ reason: "oneSided" });
  }

  return eligibleWhen(totalWords >= DM_WINDOW_MIN_WORDS, "fewWords");
};

export const agentChatEligibility = (facts: AgentChatEligibilityFacts) => {
  if (facts.deleted) return StoryUnitEligibility.Ineligible({ reason: "deletedChat" });

  return eligibleWhen(facts.purpose === "execute" || facts.answered, "unanswered");
};

export const codingSessionEligibility = ({ prompted, answered }: CodingSessionEligibilityFacts) => {
  if (!prompted) return StoryUnitEligibility.Ineligible({ reason: "noPrompt" });

  return eligibleWhen(answered, "unanswered");
};
