import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { GuardDrop, GuardStepOptions, Projection, RebaseCheck, Signature } from "./types.ts";
import { Mapping, type Step, Transform } from "@tiptap/pm/transform";
import { Array, Either, Option, pipe } from "effect";
import { guardStep } from "./guard.ts";

export interface RebaseView {
  readonly steps: ReadonlyArray<Step>;
  readonly projection: Pick<Projection, "expansion">;
}

export interface RebaseViewOptions {
  readonly coreTr: Transform;
  readonly view: RebaseView;
  readonly signature: Signature;
  readonly schema: ProseMirrorSchema;
  readonly check?: RebaseCheck;
}

interface RebaseStepOptions {
  readonly mapped: Step | null;
  readonly scratch: Transform;
  readonly signature: Signature;
  readonly schema: ProseMirrorSchema;
  readonly check: RebaseCheck;
}

const UNGUARDED_DROP = Option.none<GuardDrop>();

const UNCHECKED: RebaseCheck = () => Option.none();

const trialOf = (scratch: Transform, step: Step) =>
  pipe(
    Either.getRight(Either.try(() => step.apply(scratch.doc))),
    Option.flatMap(({ doc }) => Option.fromNullable(doc)),
    Option.map((doc) => ({
      before: scratch.doc,
      doc,
      mapping: new Mapping([...scratch.mapping.maps, step.getMap()]),
    })),
  );

const applies = (scratch: Transform, step: Step) =>
  Either.match(
    Either.try(() => scratch.maybeStep(step)),
    {
      onLeft: () => false,
      onRight: (result) => result.failed === null,
    },
  );

const guardVerdict = (step: Step, options: GuardStepOptions) =>
  Either.getOrElse(
    Either.try(() => guardStep(step, options)),
    () => Option.some<GuardDrop>({ reason: "unsupportedStep" }),
  );

const rebaseStep = ({ mapped, scratch, signature, schema, check }: RebaseStepOptions) =>
  pipe(
    Either.fromOption(Option.fromNullable(mapped), () => UNGUARDED_DROP),
    Either.flatMap((step) =>
      Option.match(guardVerdict(step, { signature, doc: scratch.doc, schema }), {
        onNone: () => Either.right(step),
        onSome: (drop) => Either.left(Option.some(drop)),
      }),
    ),
    Either.flatMap((step) =>
      Option.match(Option.flatMap(trialOf(scratch, step), check), {
        onNone: () => Either.right(step),
        onSome: (drop) => Either.left(Option.some(drop)),
      }),
    ),
    Either.filterOrLeft(
      (step) => applies(scratch, step),
      () => UNGUARDED_DROP,
    ),
  );

export const rebaseView = ({
  coreTr,
  view,
  signature,
  schema,
  check = UNCHECKED,
}: RebaseViewOptions) => {
  const count = view.steps.length;
  const mapping = new Mapping();
  const scratch = new Transform(coreTr.doc);

  Array.forEach(Array.reverse(view.steps), (step) => mapping.appendMap(step.getMap().invert()));
  mapping.appendMap(view.projection.expansion);
  mapping.appendMapping(coreTr.mapping);

  const outcomes = Array.map(view.steps, (step, index) => {
    const outcome = rebaseStep({
      mapped: step.map(mapping.slice(count - index)),
      scratch,
      signature,
      schema,
      check,
    });

    if (Either.isRight(outcome)) mapping.appendMap(outcome.right.getMap(), count - 1 - index);

    return outcome;
  });
  const failures = Array.getLefts(outcomes);

  return { scratch, dropped: failures.length, drops: Array.getSomes(failures) };
};
