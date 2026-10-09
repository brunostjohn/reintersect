import type { StorySegment } from "#story/types.ts";

export interface PanelBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export type StoryCue =
  | {
      readonly mode: "story";
      readonly index: number;
      readonly segment: StorySegment;
      readonly elapsedMs: number;
    }
  | { readonly mode: "cover" }
  | { readonly mode: "explore" };
