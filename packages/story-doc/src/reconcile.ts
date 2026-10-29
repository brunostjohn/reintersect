import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import {
  AddMarkStep,
  AddNodeMarkStep,
  AttrStep,
  type Mappable,
  Mapping,
  RemoveMarkStep,
  RemoveNodeMarkStep,
  ReplaceAroundStep,
  ReplaceStep,
  type Step,
  Transform,
} from "@tiptap/pm/transform";
import { Array, Either, Match, Option, pipe } from "effect";
import { collectAnchors } from "./anchors.ts";
import { divergence } from "./divergence.ts";
import { type NormalizeRejectionReason, normalizeView } from "./normalize.ts";
import { recreateSteps } from "./recreate.ts";

export interface ReconcileOptions {
  readonly base: Node;
  readonly next: Node;
  readonly current: Node;
  readonly schema: ProseMirrorSchema;
}

interface Span {
  readonly from: number;
  readonly to: number;
}

const EVERYWHERE = [{ from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY }];

const nodeSpan = (pos: number) => [{ from: pos, to: pos + 1 }];

const markupSpans = (step: Step) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(AddMarkStep), ({ from, to }) => [{ from, to }]),
    Match.when(Match.instanceOf(RemoveMarkStep), ({ from, to }) => [{ from, to }]),
    Match.when(Match.instanceOf(AttrStep), ({ pos }) => nodeSpan(pos)),
    Match.when(Match.instanceOf(AddNodeMarkStep), ({ pos }) => nodeSpan(pos)),
    Match.when(Match.instanceOf(RemoveNodeMarkStep), ({ pos }) => nodeSpan(pos)),
    Match.orElse(() => EVERYWHERE),
  );

const touchedSpans = (step: Step) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(ReplaceStep), ({ from, to }) => [{ from, to }]),
    Match.when(Match.instanceOf(ReplaceAroundStep), ({ from, to, gapFrom, gapTo }) => [
      { from, to: gapFrom },
      { from: gapTo, to },
    ]),
    Match.orElse(markupSpans),
  );

const writtenSpans = (step: Step) =>
  Match.value(step).pipe(
    Match.when(Match.instanceOf(ReplaceStep), ({ from, slice }) => [
      { from, to: from + slice.size },
    ]),
    Match.when(Match.instanceOf(ReplaceAroundStep), ({ from, gapFrom, gapTo, insert, slice }) => {
      const gapStart = from + insert;
      const gapEnd = gapStart + gapTo - gapFrom;

      return [
        { from, to: gapStart },
        { from: gapEnd, to: gapEnd + slice.size - insert },
      ];
    }),
    Match.orElse(markupSpans),
  );

const mapSpan = ({ from, to }: Span, mapping: Mappable) => {
  const start = mapping.map(from, 1);

  return { from: start, to: Math.max(start, mapping.map(to, -1)) };
};

const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

const conflicts = (step: Step, footprints: ReadonlyArray<Span>) =>
  Array.some(touchedSpans(step), (span) =>
    Array.some(footprints, (footprint) => overlaps(span, footprint)),
  );

const applies = (scratch: Transform, step: Step) =>
  Either.match(
    Either.try(() => scratch.maybeStep(step)),
    {
      onLeft: () => false,
      onRight: (result) => result.failed === null,
    },
  );

const knownAnchors = (base: Node) =>
  new Map(
    Array.filterMap(collectAnchors(base), ({ id, kind }) =>
      Option.map(Option.fromNullable(id), (anchorId) => [anchorId, { kind }] as const),
    ),
  );

const merge = ({ base, next, current, schema }: ReconcileOptions) => {
  const user = recreateSteps(base, next, { schema });
  const server = recreateSteps(base, current, { schema });
  const patch = pipe(
    Option.liftPredicate(server, ({ exact }) => !exact),
    Option.flatMap(({ transform }) => divergence(transform.doc, current)),
  );
  const toCurrent = new Mapping([
    ...server.transform.mapping.maps,
    ...Option.toArray(Option.map(patch, ({ map }) => map)),
  ]);
  const footprints = [
    ...Array.flatMap(server.transform.steps, (step, index) =>
      Array.map(writtenSpans(step), (span) => mapSpan(span, toCurrent.slice(index + 1))),
    ),
    ...Option.getOrElse(
      Option.map(patch, ({ spans }) => spans),
      () => [],
    ),
  ];
  const count = user.transform.steps.length;
  const mapping = new Mapping();
  const scratch = new Transform(current);

  Array.forEach(Array.reverse(user.transform.steps), (step) =>
    mapping.appendMap(step.getMap().invert()),
  );
  mapping.appendMapping(toCurrent);

  const outcomes = Array.map(user.transform.steps, (step, index) => {
    const live = Array.map(footprints, (footprint) => mapSpan(footprint, scratch.mapping));
    const outcome = pipe(
      Option.fromNullable(step.map(mapping.slice(count - index))),
      Option.filter((mapped) => !conflicts(mapped, live) && applies(scratch, mapped)),
    );

    if (Option.isSome(outcome)) mapping.appendMap(outcome.value.getMap(), count - 1 - index);

    return outcome;
  });

  return {
    merged: scratch.doc,
    dropped: count - Array.getSomes(outcomes).length,
    exact: user.exact,
    rejected: Option.none<NormalizeRejectionReason>(),
  };
};

export const reconcile = ({ base, next, current, schema }: ReconcileOptions) =>
  Either.match(normalizeView({ base, next, projection: { anchors: knownAnchors(base) }, schema }), {
    onLeft: ({ reason }) => ({
      merged: current,
      dropped: recreateSteps(base, next, { schema }).transform.steps.length,
      exact: false,
      rejected: Option.some(reason),
    }),
    onRight: (normalized) => merge({ base, next: normalized, current, schema }),
  });
