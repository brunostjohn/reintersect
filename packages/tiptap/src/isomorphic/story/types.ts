import type { StoryGate } from "@reintersect/effect/schema/stories";
import type { Node } from "@tiptap/pm/model";
import type { TextRange } from "#isomorphic/anchor/textAnchor.ts";

export interface StoryBlockLocation {
  readonly node: Node;
  readonly pos: number;
}

export interface StoryPassageSpan extends TextRange {
  readonly node: Node;
  readonly pos: number;
}

export interface StoryPassageText {
  readonly text: string;
  readonly spans: ReadonlyArray<StoryPassageSpan>;
}

export interface StoryPassageSegment {
  readonly from: number;
  readonly to: number;
}

export interface StoryPassageGateRun extends TextRange {
  readonly gate: StoryGate | null;
}

export interface StoryPassageMatch {
  readonly range: TextRange;
  readonly run: StoryPassageGateRun;
  readonly offset: number;
  readonly context: number;
}
