import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, type Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import {
  AddNodeMarkStep,
  AttrStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  type Transform,
} from "@tiptap/pm/transform";
import { Array, Option, Predicate, pipe, Record } from "effect";
import { diffInline, REFUSED, type Skip, tryStep } from "./diffInline.ts";
import {
  alignKeys,
  anchorKey,
  type ChangeRun,
  containsAnchor,
  type EqualRun,
  fixedPointGaps,
  isAnchorNode,
  stableKey,
} from "./tokens.ts";

export interface DiffChildrenOptions {
  readonly transform: Transform;
  readonly schema: ProseMirrorSchema;
  readonly base: Fragment;
  readonly next: Fragment;
  readonly start: number;
}

interface DiffNodeOptions {
  readonly transform: Transform;
  readonly schema: ProseMirrorSchema;
  readonly base: Node;
  readonly next: Node;
  readonly pos: number;
}

interface SegmentUnit {
  readonly _tag: "Segment";
  readonly base: readonly [number, number];
  readonly next: readonly [number, number];
}

interface PinnedUnit {
  readonly _tag: "Pinned";
  readonly base: number;
  readonly next: number;
}

type ChildUnit = SegmentUnit | PinnedUnit;

interface ChildrenContext {
  readonly transform: Transform;
  readonly schema: ProseMirrorSchema;
  readonly base: ReadonlyArray<Node>;
  readonly next: ReadonlyArray<Node>;
  readonly positions: ReadonlyArray<number>;
}

export const blockKey = (node: Node) =>
  isAnchorNode(node)
    ? anchorKey(node)
    : Option.match(Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString), {
        onNone: () => `t:${node.type.name}`,
        onSome: (blockId) => `b:${blockId}`,
      });

const sameAttrValue = (base: unknown, next: unknown) =>
  base === next || stableKey(base) === stableKey(next);

const pinnedIndices = (children: ReadonlyArray<Node>) =>
  Array.filterMap(children, (child, index) =>
    Option.liftPredicate(index, () => containsAnchor(child)),
  );

const childUnits = (base: ReadonlyArray<Node>, next: ReadonlyArray<Node>) => {
  const basePinned = pinnedIndices(base);
  const nextPinned = pinnedIndices(next);
  const pinsAlign =
    basePinned.length === nextPinned.length &&
    Array.every(
      Array.zip(basePinned, nextPinned),
      ([baseIndex, nextIndex]) => blockKey(base[baseIndex]) === blockKey(next[nextIndex]),
    );

  if (!pinsAlign) {
    return Array.of<ChildUnit>({ _tag: "Segment", base: [0, base.length], next: [0, next.length] });
  }

  const segments = Array.zipWith(
    fixedPointGaps(basePinned, base.length),
    fixedPointGaps(nextPinned, next.length),
    (baseRange, nextRange): ChildUnit => ({ _tag: "Segment", base: baseRange, next: nextRange }),
  );
  const pins = Array.zipWith(
    basePinned,
    nextPinned,
    (baseIndex, nextIndex): ChildUnit => ({ _tag: "Pinned", base: baseIndex, next: nextIndex }),
  );

  return Array.flatMap(segments, (segment, index) =>
    index < pins.length ? [segment, pins[index]] : [segment],
  );
};

const diffContent = ({
  transform,
  schema,
  base,
  next,
  pos,
}: DiffNodeOptions): ReadonlyArray<Skip> => {
  const options = { transform, schema, base: base.content, next: next.content, start: pos + 1 };

  if (base.isLeaf) return [];

  return base.inlineContent ? diffInline(options) : diffChildren(options);
};

const diffMarkup = ({ transform, base, next, pos }: DiffNodeOptions) => {
  const attrSteps = base.hasMarkup(base.type, next.attrs, base.marks)
    ? []
    : pipe(
        Record.keys(next.attrs),
        Array.filter(
          (name) =>
            name !== STORY_BLOCK_ID_ATTR && !sameAttrValue(base.attrs[name], next.attrs[name]),
        ),
        Array.map((name) => new AttrStep(pos, name, next.attrs[name])),
      );
  const markSteps = [
    ...Array.map(
      Array.filter(base.marks, (mark) => !mark.isInSet(next.marks)),
      (mark) => new RemoveNodeMarkStep(pos, mark),
    ),
    ...Array.map(
      Array.filter(next.marks, (mark) => !mark.isInSet(base.marks)),
      (mark) => new AddNodeMarkStep(pos, mark),
    ),
  ];

  return Array.flatMap([...attrSteps, ...markSteps], (step) => tryStep(transform, step));
};

const retypeStep = ({ transform, next, pos }: DiffNodeOptions) =>
  Option.match(Option.fromNullable(transform.doc.nodeAt(pos)), {
    onNone: () => REFUSED,
    onSome: (current) =>
      tryStep(
        transform,
        new ReplaceAroundStep(
          pos,
          pos + current.nodeSize,
          pos + 1,
          pos + current.nodeSize - 1,
          new Slice(Fragment.from(next.type.create(next.attrs, null, next.marks)), 0, 0),
          1,
          true,
        ),
      ),
  });

const replaceNode = ({ transform, base, next, pos }: DiffNodeOptions) =>
  containsAnchor(base) || containsAnchor(next)
    ? REFUSED
    : tryStep(
        transform,
        new ReplaceStep(pos, pos + base.nodeSize, new Slice(Fragment.from(next), 0, 0)),
      );

const retype = (options: DiffNodeOptions) => {
  const { base, next } = options;

  if (base.isLeaf || next.isLeaf) return replaceNode(options);

  if (next.type.validContent(base.content)) {
    const retyped = retypeStep(options);

    return [...retyped, ...diffContent(options)];
  }

  if (base.type.validContent(next.content)) {
    const contentSkips = diffContent(options);

    return [...contentSkips, ...retypeStep(options)];
  }

  return replaceNode(options);
};

const diffNode = (options: DiffNodeOptions): ReadonlyArray<Skip> => {
  const { base, next } = options;

  if (base.eq(next)) return [];
  if (isAnchorNode(base) || isAnchorNode(next)) return REFUSED;
  if (base.type !== next.type) return retype(options);

  const contentSkips = diffContent(options);

  return [...contentSkips, ...diffMarkup(options)];
};

const equalRun = (context: ChildrenContext, run: EqualRun) =>
  Array.flatMap(Array.reverse(Array.makeBy(run.length, (index) => index)), (index) =>
    diffNode({
      transform: context.transform,
      schema: context.schema,
      base: context.base[run.base + index],
      next: context.next[run.next + index],
      pos: context.positions[run.base + index],
    }),
  );

const changeRun = ({ transform, base, next, positions }: ChildrenContext, run: ChangeRun) => {
  const removed = base.slice(run.base, run.base + run.baseLength);
  const inserted = next.slice(run.next, run.next + run.nextLength);

  if (Array.some([...removed, ...inserted], containsAnchor)) return REFUSED;

  return tryStep(
    transform,
    new ReplaceStep(
      positions[run.base],
      positions[run.base + run.baseLength],
      new Slice(Fragment.fromArray(inserted), 0, 0),
    ),
  );
};

const diffSegment = (context: ChildrenContext, { base, next }: SegmentUnit) => {
  const segment = {
    ...context,
    base: context.base.slice(base[0], base[1]),
    next: context.next.slice(next[0], next[1]),
    positions: context.positions.slice(base[0], base[1] + 1),
  };
  const runs = alignKeys(Array.map(segment.base, blockKey), Array.map(segment.next, blockKey));

  return Array.flatMap(Array.reverse(runs), (run) =>
    run._tag === "Equal" ? equalRun(segment, run) : changeRun(segment, run),
  );
};

const retryFailed = (transform: Transform, skips: ReadonlyArray<Skip>) =>
  Array.filter(skips, (skip) => {
    if (skip._tag === "Refused") return true;

    return Option.match(Option.fromNullable(skip.step.map(transform.mapping.slice(skip.at))), {
      onNone: () => true,
      onSome: (step) => Array.isNonEmptyReadonlyArray(tryStep(transform, step)),
    });
  });

export const diffChildren = ({
  transform,
  schema,
  base,
  next,
  start,
}: DiffChildrenOptions): ReadonlyArray<Skip> => {
  if (base.eq(next)) return [];

  const context = {
    transform,
    schema,
    base: base.content,
    next: next.content,
    positions: Array.scan(base.content, start, (pos, child) => pos + child.nodeSize),
  };
  const skips = Array.flatMap(Array.reverse(childUnits(context.base, context.next)), (unit) =>
    unit._tag === "Pinned"
      ? diffNode({
          transform,
          schema,
          base: context.base[unit.base],
          next: context.next[unit.next],
          pos: context.positions[unit.base],
        })
      : diffSegment(context, unit),
  );

  return retryFailed(transform, skips);
};
