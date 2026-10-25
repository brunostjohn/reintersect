import type {
  CallCardDisplay,
  CallPanelDisplay,
  CallStageDisplay,
} from "$lib/components/replica/types";
import type { StoryCallItem, StoryCallLine, StoryPhase } from "$lib/story/types";

export type CallsView = "room" | "chat";

export type ChecklistPhase = Extract<StoryPhase, "done" | "agreed">;

export type TalkStep = "join" | "ask" | "agree" | "more";

export interface LineCue {
  line: StoryCallLine;
  step: TalkStep;
  delayMs: number;
  typeMs: number;
}

export interface ItemCue {
  item: StoryCallItem;
  step: TalkStep;
  delayMs: number;
}

export interface CallsState {
  view: CallsView;
  dim: number;
  checklist: ChecklistPhase;
  stage: CallStageDisplay;
  panel: CallPanelDisplay;
  card: CallCardDisplay;
}
