import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryGateContent } from "#svelte/nodes/story/types.ts";

export interface StoryPassageTarget {
  readonly anchor: StoryPassageAnchor;
  readonly gate: StoryGate | null;
}

export type StoryBubbleMode =
  | { readonly kind: "format" }
  | { readonly kind: "steer"; readonly passage: StoryPassageTarget }
  | { readonly kind: "react"; readonly passage: StoryPassageTarget }
  | { readonly kind: "private"; readonly target: StoryGateContent };
