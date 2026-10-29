import type { Node } from "@tiptap/pm/model";
import { StepMap } from "@tiptap/pm/transform";
import { Array, Option, pipe } from "effect";
import { blockKey } from "./diffBlocks.ts";
import { alignKeys } from "./tokens.ts";

interface DivergentRange {
  readonly fromA: number;
  readonly toA: number;
  readonly fromB: number;
  readonly toB: number;
}

interface PairOptions {
  readonly a: Node;
  readonly b: Node;
  readonly posA: number;
  readonly posB: number;
}

const inlineRanges = ({ a, b, posA, posB }: PairOptions) =>
  pipe(
    Option.all([
      Option.fromNullable(a.content.findDiffStart(b.content)),
      Option.fromNullable(a.content.findDiffEnd(b.content)),
    ]),
    Option.map(([diffStart, end]): DivergentRange => {
      const start = Math.min(diffStart, end.a, end.b);

      return { fromA: posA + start, toA: posA + end.a, fromB: posB + start, toB: posB + end.b };
    }),
    Option.toArray,
  );

const childRanges = ({ a, b, posA, posB }: PairOptions): ReadonlyArray<DivergentRange> => {
  const startsA = Array.scan(a.children, posA, (pos, child) => pos + child.nodeSize);
  const startsB = Array.scan(b.children, posB, (pos, child) => pos + child.nodeSize);

  return Array.flatMap(
    alignKeys(Array.map(a.children, blockKey), Array.map(b.children, blockKey)),
    (run): ReadonlyArray<DivergentRange> =>
      run._tag === "Equal"
        ? Array.flatMap(
            Array.makeBy(run.length, (offset) => offset),
            (offset) =>
              nodeRanges({
                a: a.child(run.base + offset),
                b: b.child(run.next + offset),
                posA: startsA[run.base + offset],
                posB: startsB[run.next + offset],
              }),
          )
        : [
            {
              fromA: startsA[run.base],
              toA: startsA[run.base + run.baseLength],
              fromB: startsB[run.next],
              toB: startsB[run.next + run.nextLength],
            },
          ],
  );
};

const contentRanges = (options: PairOptions) =>
  options.a.inlineContent ? inlineRanges(options) : childRanges(options);

const nodeRanges = ({ a, b, posA, posB }: PairOptions): ReadonlyArray<DivergentRange> => {
  if (a.eq(b)) return [];

  if (a.isLeaf || !a.sameMarkup(b)) {
    return [{ fromA: posA, toA: posA + a.nodeSize, fromB: posB, toB: posB + b.nodeSize }];
  }

  return contentRanges({ a, b, posA: posA + 1, posB: posB + 1 });
};

export const divergence = (doc: Node, target: Node) =>
  pipe(
    contentRanges({ a: doc, b: target, posA: 0, posB: 0 }),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray<DivergentRange>),
    Option.map((ranges) => ({
      map: new StepMap(
        Array.flatMap(ranges, ({ fromA, toA, fromB, toB }) => [fromA, toA - fromA, toB - fromB]),
      ),
      spans: Array.map(ranges, ({ fromB, toB }) => ({ from: fromB, to: toB })),
    })),
  );
