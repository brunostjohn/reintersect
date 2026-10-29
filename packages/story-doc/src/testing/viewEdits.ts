import type { StoryMarkJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, FastCheck } from "effect";
import { BOLD, CODE, gateMark } from "./builders.ts";
import { ITALIC, LENS_GATES, LINK, lensTextArbitrary } from "./scenario.ts";

type PastedBlockOrigin = "copy" | "hidden";

const target = FastCheck.nat();

const span = FastCheck.integer({ min: 1, max: 8 });

const gateMarkArbitrary = FastCheck.constantFrom(
  ...Array.map(LENS_GATES, ({ gate }) => gateMark(gate)),
);

const insertedMarksArbitrary = FastCheck.oneof(
  { arbitrary: FastCheck.subarray<StoryMarkJson>([BOLD, ITALIC]), weight: 4 },
  { arbitrary: gateMarkArbitrary.map((mark) => [mark]), weight: 1 },
);

const tagged = <const Tag extends string>(tag: Tag) => FastCheck.constant(tag);

export const viewEditArbitrary = FastCheck.oneof(
  {
    arbitrary: FastCheck.record({
      _tag: tagged("InsertText"),
      target,
      offset: target,
      value: lensTextArbitrary,
      marks: insertedMarksArbitrary,
    }),
    weight: 4,
  },
  {
    arbitrary: FastCheck.record({ _tag: tagged("DeleteText"), target, offset: target, span }),
    weight: 3,
  },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("DeleteRange"),
      target,
      offset: target,
      reach: FastCheck.integer({ min: 1, max: 3 }),
      endOffset: target,
    }),
    weight: 2,
  },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("ToggleMark"),
      target,
      offset: target,
      span,
      mark: FastCheck.oneof(FastCheck.constantFrom(BOLD, ITALIC, LINK, CODE), gateMarkArbitrary),
    }),
    weight: 2,
  },
  {
    arbitrary: FastCheck.record({ _tag: tagged("ClearFormatting"), target, offset: target, span }),
    weight: 1,
  },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("Split"),
      target,
      offset: target,
      deep: FastCheck.boolean(),
    }),
    weight: 2,
  },
  { arbitrary: FastCheck.record({ _tag: tagged("Join"), target }), weight: 1 },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("SetHeading"),
      target,
      level: FastCheck.constantFrom(1, 2, 3),
    }),
    weight: 1,
  },
  { arbitrary: FastCheck.record({ _tag: tagged("SetParagraph"), target }), weight: 1 },
  { arbitrary: FastCheck.record({ _tag: tagged("SetCodeBlock"), target }), weight: 1 },
  {
    arbitrary: FastCheck.record({ _tag: tagged("Wrap"), target, ordered: FastCheck.boolean() }),
    weight: 1,
  },
  { arbitrary: FastCheck.record({ _tag: tagged("Unwrap"), target }), weight: 1 },
  {
    arbitrary: FastCheck.record({ _tag: tagged("InsertBlock"), target, value: lensTextArbitrary }),
    weight: 1,
  },
  { arbitrary: FastCheck.record({ _tag: tagged("DeleteBlock"), target }), weight: 1 },
  {
    arbitrary: FastCheck.record({ _tag: tagged("MoveBlock"), target, destination: target }),
    weight: 2,
  },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("PasteBlock"),
      target,
      destination: target,
      origin: FastCheck.constantFrom<PastedBlockOrigin>("copy", "hidden"),
      value: lensTextArbitrary,
    }),
    weight: 1,
  },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("PasteAnchor"),
      target,
      offset: target,
      source: target,
      inline: FastCheck.boolean(),
    }),
    weight: 1,
  },
  { arbitrary: FastCheck.record({ _tag: tagged("DeleteAnchor"), target }), weight: 1 },
  {
    arbitrary: FastCheck.record({
      _tag: tagged("MoveAnchor"),
      target,
      destination: target,
      offset: target,
    }),
    weight: 1,
  },
);

export type ViewEdit =
  typeof viewEditArbitrary extends FastCheck.Arbitrary<infer Edit> ? Edit : never;

export const viewEditScriptArbitrary = (maxLength: number) =>
  FastCheck.array(viewEditArbitrary, { maxLength });

export const viewEditScriptsArbitrary = (maxLength: number) =>
  FastCheck.array(viewEditScriptArbitrary(maxLength), { minLength: 4, maxLength: 4 });
