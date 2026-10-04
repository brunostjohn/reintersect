import type { TextAnchor } from "@reintersect/tiptap/isomorphic";

export interface TextReactionMarkerRow {
  readonly emoji: string;
  readonly actors: ReadonlyArray<unknown>;
}

export interface TextReactionMarkerGroup {
  readonly key: string;
  readonly anchor: TextAnchor;
  readonly rows: ReadonlyArray<TextReactionMarkerRow>;
}
