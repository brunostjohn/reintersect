import type { StoryComposeState, StorySourceKind } from "@reintersect/effect/schema";
import type { MomentPoint } from "./timelineLayout";

export interface TimelineMoment extends MomentPoint {
  readonly title: string | null;
  readonly storyId: string;
  readonly sourceKind: StorySourceKind;
  readonly postId: string | null;
  readonly callId: string | null;
  readonly decisionId: string | null;
}

export interface TimelineMomentBlock {
  readonly key: string;
  readonly storyIds: ReadonlyArray<string>;
}

export interface TimelineMomentsRange {
  readonly from: number;
  readonly to: number;
}

export interface TimelineStoryMenuRow {
  readonly kind: "story";
  readonly storyId: string;
  readonly compose: StoryComposeState | null;
}

export interface TimelineMomentMenuRow {
  readonly kind: "moment";
  readonly moment: TimelineMoment;
}

export type TimelineMenuRow = TimelineStoryMenuRow | TimelineMomentMenuRow;

export interface TimelineZoomBy {
  readonly ratio: number;
  readonly clientX: number;
}

export interface TimelineGestureTarget {
  readonly panBy: (deltaPx: number) => void;
  readonly stopPanning: () => void;
  readonly zoomBy: (zoom: TimelineZoomBy) => void;
}
