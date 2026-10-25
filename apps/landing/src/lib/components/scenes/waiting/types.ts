import type { PersonId, StoryPhase } from "$lib/story/types";

export type WaitingViewer = Extract<PersonId, "maya" | "sam">;

export type ChecklistPhase = Extract<StoryPhase, "discussing" | "waiting">;

export interface ChecklistStatus {
  from: ChecklistPhase;
  to: ChecklistPhase;
  progress: number;
}

export interface WaitingState {
  viewer: WaitingViewer;
  handoff: number;
  status: ChecklistStatus;
  mention: number;
  mentionTag: number;
  why: number;
  catchUp: number;
  pressed: boolean;
  focus: number;
  flash: number;
  reply: number;
  replyTag: number;
}
