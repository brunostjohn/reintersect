import type { StoryGate, StoryGateKind, StoryLiveKind } from "@reintersect/effect/schema";
import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
import type {
  MessageRunAttrs,
  StoryPassageAnchor,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Component } from "svelte";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";

export interface StoryGatePerson {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string | null;
}

export interface StoryGateLabel {
  readonly kind: StoryGateKind;
  readonly label: string;
  readonly people: ReadonlyArray<StoryGatePerson>;
  readonly peopleCount: number;
}

export interface StoryGateRange {
  readonly blockId: string;
  readonly anchor: TextAnchor;
}

export interface StoryGateContent {
  readonly blockIds: ReadonlyArray<string>;
  readonly ranges: ReadonlyArray<StoryGateRange>;
}

export interface StoryGateTarget extends StoryGateContent {
  readonly gate: StoryGate;
}

export interface StoryGateChoice {
  readonly gate: StoryGate;
  readonly label: StoryGateLabel;
}

export interface StoryAgentNoun {
  readonly lower: string;
  readonly lowerPlural: string;
  readonly title: string;
  readonly titlePlural: string;
  readonly indefinite: string;
}

export type StoryRunState = "queued" | "writing" | "applied" | "failed" | "undone";

export interface StoryBlockRun {
  readonly runId: string;
  readonly state: StoryRunState;
}

export interface StoryAskInput {
  readonly blockId: string;
  readonly prompt: string;
  readonly gate: StoryGate | null;
}

export interface StoryRetryInput {
  readonly runId: string;
}

export interface StorySteerInput {
  readonly anchor: StoryPassageAnchor;
  readonly instruction: string;
  readonly gate: StoryGate | null;
}

export interface StoryReactInput {
  readonly anchor: StoryPassageAnchor;
  readonly emoji: string;
  readonly gate: StoryGate | null;
}

export interface StoryLiveBlockProps {
  readonly kind: StoryLiveKind;
  readonly storyId: string;
}

export interface StoryMessageRunProps {
  readonly attrs: MessageRunAttrs;
}

export interface StoryEditorAdapter {
  readonly storyId: string;
  readonly audienceLabel: string;
  readonly useGateLabel: FromAdapter<StoryGateLabel, StoryGate>;
  readonly agentNoun: StoryAgentNoun;
  readonly widenGate?: (target: StoryGateTarget) => void;
  readonly narrowGate?: (target: StoryGateTarget) => void;
  readonly useGateChoices?: FromAdapter<ReadonlyArray<StoryGateChoice>, string>;
  readonly liveBlock?: Component<StoryLiveBlockProps>;
  readonly messageRun?: Component<StoryMessageRunProps>;
  readonly ask?: (input: StoryAskInput) => void;
  readonly retry?: (input: StoryRetryInput) => void;
  readonly steer?: (input: StorySteerInput) => void;
  readonly react?: (input: StoryReactInput) => void;
  readonly runFor?: FromAdapter<StoryBlockRun, string | null>;
}

export type StoryEmojiFrame = "bare" | "boxed";
