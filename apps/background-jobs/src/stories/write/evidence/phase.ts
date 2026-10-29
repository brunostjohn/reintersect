import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { StoryPhase } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

const STORY_PHASE_OF_CONVERSATION: Readonly<Record<ConversationPhase, StoryPhase>> = {
  discussing: "discussing",
  waiting: "waiting",
  agreed: "discussing",
  decided: "doing",
  doing: "doing",
  done: "done",
  quiet: "quiet",
};

export const storyPhaseOfConversation = (phase: ConversationPhase) =>
  STORY_PHASE_OF_CONVERSATION[phase];

export const supportedStoryPhases = (phases: ReadonlyArray<ConversationPhase>) =>
  Array.dedupe(
    Array.filterMap(phases, (phase) =>
      Option.liftPredicate(storyPhaseOfConversation(phase), (mapped) => mapped !== "quiet"),
    ),
  );
