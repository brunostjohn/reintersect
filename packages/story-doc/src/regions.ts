import type { Node } from "@tiptap/pm/model";
import type { StoryBlockRegion } from "#ops/schema";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Match } from "effect";

type Phase = "body" | "now" | "history";

export interface BlockRegionEntry {
  readonly node: Node;
  readonly region: StoryBlockRegion;
}

const isMarker = (node: Node, kind: "now" | "history") =>
  node.type.name === STORY_NODE.region && node.attrs.kind === kind;

const step = (phase: Phase, node: Node): readonly [Phase, StoryBlockRegion] =>
  Match.value(node).pipe(
    Match.when(
      (each: Node) => each.type.name === STORY_NODE.title,
      () => [phase, "title"] as const,
    ),
    Match.when(
      () => phase === "history",
      () => [phase, node.type.name === STORY_NODE.live ? "live" : "history"] as const,
    ),
    Match.when(
      (each: Node) => isMarker(each, "history"),
      () => ["history", "history"] as const,
    ),
    Match.when(
      (each: Node) => isMarker(each, "now"),
      () => ["now", "now"] as const,
    ),
    Match.when(
      (each: Node) => each.type.name === STORY_NODE.live,
      () => ["body", "live"] as const,
    ),
    Match.when(
      (each: Node) => phase === "now" && each.type.name === "paragraph",
      () => ["now", "now"] as const,
    ),
    Match.orElse(() => ["body", "body"] as const),
  );

const OPENING_PHASE: Phase = "body";

export const blockRegions = (doc: Node) =>
  Array.zipWith(
    doc.children,
    Array.mapAccum(doc.children, OPENING_PHASE, step)[1],
    (node, region): BlockRegionEntry => ({ node, region }),
  );
