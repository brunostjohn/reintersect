import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, Schema } from "effect";
import { segmentsHash } from "./hash.ts";

export interface StorySegmentGates {
  readonly passGate: StoryGate | null;
  readonly sectionGate: StoryGate | null;
}

interface StorySegments<A> {
  readonly segments: Array.NonEmptyReadonlyArray<ReadonlyArray<A>>;
  readonly fixed: ReadonlyArray<Array.NonEmptyReadonlyArray<A>>;
}

export const isFixedInline =
  ({ passGate, sectionGate }: StorySegmentGates) =>
  (node: StoryNodeJson) =>
    node.type === STORY_NODE.hiddenInline ||
    Option.match(
      Array.findFirst(node.marks ?? [], (mark) => mark.type === STORY_GATE_MARK),
      {
        onNone: () => sectionGate !== passGate,
        onSome: (mark) =>
          !Option.exists(
            Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs?.gate),
            (gate) => gate === passGate,
          ),
      },
    );

export const splitSegments = <A>(items: ReadonlyArray<A>, isFixed: (item: A) => boolean) =>
  Array.reduce<Array.NonEmptyArray<A>, StorySegments<A>>(
    Array.match(items, {
      onEmpty: () => Array.empty<Array.NonEmptyArray<A>>(),
      onNonEmpty: (all) => Array.groupWith(all, (left, right) => isFixed(left) === isFixed(right)),
    }),
    { segments: [[]], fixed: [] },
    (split, run) =>
      isFixed(Array.headNonEmpty(run))
        ? {
            segments: Array.append(split.segments, Array.empty<A>()),
            fixed: Array.append(split.fixed, run),
          }
        : { segments: Array.setNonEmptyLast(split.segments, run), fixed: split.fixed },
  );

export const storyBlockSegments = (block: StoryNodeJson, gates: StorySegmentGates) =>
  splitSegments(block.content ?? [], isFixedInline(gates));

export const visibleBlockHash = (block: StoryNodeJson, gates: StorySegmentGates) =>
  segmentsHash({ block, segments: storyBlockSegments(block, gates).segments });
