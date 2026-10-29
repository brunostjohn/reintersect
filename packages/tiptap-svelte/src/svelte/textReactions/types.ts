import type {
  StoryBlockLocation,
  StoryPassageSegment,
  TextAnchor,
  TextRange,
} from "@reintersect/tiptap/isomorphic";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { DecorationSet } from "@tiptap/pm/view";
import type { Array, HashSet, Option } from "effect";

export interface TextReactionMarkerRow {
  readonly emoji: string;
  readonly actors: ReadonlyArray<unknown>;
}

export interface TextReactionMarkerGroup {
  readonly key: string;
  readonly anchor: TextAnchor;
  readonly rows: ReadonlyArray<TextReactionMarkerRow>;
}

export interface PassageAnchorEntry {
  readonly key: string;
  readonly anchor: StoryPassageAnchor;
}

export interface PlacedPassageRange extends TextRange {
  readonly segments: Array.NonEmptyReadonlyArray<StoryPassageSegment>;
}

export interface PassagePlacement {
  readonly block: StoryBlockLocation;
  readonly range: Option.Option<PlacedPassageRange>;
}

export interface TrackedPassage extends PassageAnchorEntry {
  readonly placement: Option.Option<PassagePlacement>;
}

export interface PlacedPassage {
  readonly key: string;
  readonly segments: Array.NonEmptyReadonlyArray<StoryPassageSegment>;
}

export interface PassageAnchorsModel {
  readonly passages: ReadonlyArray<TrackedPassage>;
  readonly active: string | null;
  readonly flashing: HashSet.HashSet<string>;
}

export interface PassageAnchorsState extends PassageAnchorsModel {
  readonly decorations: DecorationSet;
}

export interface PassageAnchorsMeta {
  readonly entries?: ReadonlyArray<PassageAnchorEntry>;
  readonly active?: string | null;
  readonly flashing?: ReadonlyArray<string>;
}
