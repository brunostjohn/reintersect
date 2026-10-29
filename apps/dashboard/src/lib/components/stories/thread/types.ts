import type { StoryComposeFailure, StoryComposeState } from "@reintersect/effect/schema";

export type StoryThreadRefusal = "limit" | "failed";

export interface StoryComposeSource {
  readonly composeState: StoryComposeState | null;
  readonly composePrompt: string | null;
  readonly composeFailure: string | null;
}

export interface StoryComposeView {
  readonly state: StoryComposeState;
  readonly prompt: string;
  readonly failure: StoryComposeFailure;
}

export interface StoryComposePageState {
  readonly view: StoryComposeView;
  readonly retry: () => void;
  readonly dismiss: () => void;
}
