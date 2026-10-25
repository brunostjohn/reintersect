import type { ChatEntry, NudgeDisplay, PaneDisplay } from "$lib/components/replica/types";
import type { StoryPhase } from "$lib/story/types";

export interface ChatHistory {
  full: readonly ChatEntry[];
  recent: readonly ChatEntry[];
}

export type DecisionPhase = Extract<StoryPhase, "discussing" | "agreed" | "decided">;

export type AgentPhase = Extract<StoryPhase, "decided" | "doing" | "done">;

export interface DecisionState {
  history: ChatHistory;
  moment: readonly ChatEntry[];
  nudge: NudgeDisplay | null;
  paneProgress: number;
  pane: PaneDisplay | null;
}
