import { Fragment, Mark, type Schema as ProseMirrorSchema, Slice } from "@tiptap/pm/model";
import {
  AddMarkStep,
  RemoveMarkStep,
  ReplaceStep,
  type Step,
  type Transform,
} from "@tiptap/pm/transform";
import { Array, Either, Equivalence, Option, pipe, Record } from "effect";
import {
  alignKeys,
  anchorKey,
  type ChangeRun,
  type EqualRun,
  fixedPointGaps,
  type InlineToken,
  isAnchorToken,
  stableKey,
  tokenize,
  tokenKey,
  tokenMarks,
  tokenSize,
} from "./tokens.ts";

export interface DiffInlineOptions {
  readonly transform: Transform;
  readonly schema: ProseMirrorSchema;
  readonly base: Fragment;
  readonly next: Fragment;
  readonly start: number;
}

interface SegmentOptions {
  readonly transform: Transform;
  readonly schema: ProseMirrorSchema;
  readonly base: ReadonlyArray<InlineToken>;
  readonly next: ReadonlyArray<InlineToken>;
  readonly positions: ReadonlyArray<number>;
}

interface MarkChange {
  readonly mark: Mark;
  readonly index: number;
  readonly from: number;
  readonly to: number;
}

export interface FailedStep {
  readonly _tag: "Failed";
  readonly step: Step;
  readonly at: number;
}

export interface RefusedChange {
  readonly _tag: "Refused";
}

export type Skip = FailedStep | RefusedChange;

type MarkStepFactory = (change: MarkChange, to: number) => Step;

export const REFUSED: ReadonlyArray<Skip> = [{ _tag: "Refused" }];

const anchorKeysEqual = Array.getEquivalence(Equivalence.string);

export const tryStep = (transform: Transform, step: Step): ReadonlyArray<Skip> =>
  Either.isRight(Either.try(() => transform.step(step)))
    ? []
    : [{ _tag: "Failed", step, at: transform.steps.length }];

const anchorIndices = (tokens: ReadonlyArray<InlineToken>) =>
  Array.filterMap(tokens, (token, index) =>
    Option.liftPredicate(index, () => isAnchorToken(token)),
  );

const tokenText = (token: InlineToken) => (token._tag === "Text" ? token.text : "");

const inlineNodes = (schema: ProseMirrorSchema, tokens: ReadonlyArray<InlineToken>) =>
  Array.match(tokens, {
    onEmpty: () => [],
    onNonEmpty: (nonEmpty) =>
      Array.map(
        Array.groupWith(
          nonEmpty,
          (head, token) =>
            head._tag === "Text" && token._tag === "Text" && Mark.sameSet(head.marks, token.marks),
        ),
        (group) => {
          const head = Array.headNonEmpty(group);

          return head._tag === "Atom"
            ? head.node
            : schema.text(Array.join(Array.map(group, tokenText), ""), head.marks);
        },
      ),
  });

const replaceRun = ({ transform, schema, next, positions }: SegmentOptions, run: ChangeRun) => {
  const nodes = inlineNodes(schema, next.slice(run.next, run.next + run.nextLength));
  const step = new ReplaceStep(
    positions[run.base],
    positions[run.base + run.baseLength],
    new Slice(Fragment.fromArray(nodes), 0, 0),
  );

  return tryStep(transform, step);
};

const maximalMarkSteps = (changes: ReadonlyArray<MarkChange>, make: MarkStepFactory) =>
  pipe(
    Array.groupBy(changes, (change) => stableKey(change.mark.toJSON())),
    Record.values,
    Array.flatMap((group) =>
      Array.groupWith(
        Array.map(group, (change, rank) => ({ change, run: change.index - rank })),
        (head, entry) => head.run === entry.run,
      ),
    ),
    Array.map((run) => make(Array.headNonEmpty(run).change, Array.lastNonEmpty(run).change.to)),
  );

const markRun = ({ transform, base, next, positions }: SegmentOptions, run: EqualRun) => {
  const changes = Array.makeBy(run.length, (offset) => {
    const index = run.base + offset;
    const baseMarks = tokenMarks(base[index]);
    const nextMarks = tokenMarks(next[run.next + offset]);
    const changeOf = (mark: Mark) => ({
      mark,
      index,
      from: positions[index],
      to: positions[index + 1],
    });

    return {
      removed: Array.map(
        Array.filter(baseMarks, (mark) => !mark.isInSet(nextMarks)),
        changeOf,
      ),
      added: Array.map(
        Array.filter(nextMarks, (mark) => !mark.isInSet(baseMarks)),
        changeOf,
      ),
    };
  });
  const steps = [
    ...maximalMarkSteps(
      Array.flatMap(changes, ({ removed }) => removed),
      ({ from, mark }, to) => new RemoveMarkStep(from, to, mark),
    ),
    ...maximalMarkSteps(
      Array.flatMap(changes, ({ added }) => added),
      ({ from, mark }, to) => new AddMarkStep(from, to, mark),
    ),
  ];

  return Array.flatMap(steps, (step) => tryStep(transform, step));
};

const diffSegment = (options: SegmentOptions) =>
  Array.flatMap(
    Array.reverse(alignKeys(Array.map(options.base, tokenKey), Array.map(options.next, tokenKey))),
    (run) => (run._tag === "Change" ? replaceRun(options, run) : markRun(options, run)),
  );

export const diffInline = ({ transform, schema, base, next, start }: DiffInlineOptions) => {
  if (base.eq(next)) return [];

  const baseTokens = tokenize(base);
  const nextTokens = tokenize(next);
  const baseAnchors = Array.filter(baseTokens, isAnchorToken);
  const nextAnchors = Array.filter(nextTokens, isAnchorToken);
  const sameAnchors = anchorKeysEqual(
    Array.map(baseAnchors, ({ node }) => anchorKey(node)),
    Array.map(nextAnchors, ({ node }) => anchorKey(node)),
  );

  if (!sameAnchors) return REFUSED;

  const positions = Array.scan(baseTokens, start, (pos, token) => pos + tokenSize(token));
  const driftedAnchors = Array.flatMap(
    Array.zip(baseAnchors, nextAnchors),
    ([baseAnchor, nextAnchor]) => (baseAnchor.node.eq(nextAnchor.node) ? [] : REFUSED),
  );
  const segments = Array.zip(
    fixedPointGaps(anchorIndices(baseTokens), baseTokens.length),
    fixedPointGaps(anchorIndices(nextTokens), nextTokens.length),
  );

  const segmentSkips = Array.flatMap(
    Array.reverse(segments),
    ([[baseFrom, baseTo], [nextFrom, nextTo]]) =>
      diffSegment({
        transform,
        schema,
        base: baseTokens.slice(baseFrom, baseTo),
        next: nextTokens.slice(nextFrom, nextTo),
        positions: positions.slice(baseFrom, baseTo + 1),
      }),
  );

  return [...driftedAnchors, ...segmentSkips];
};
