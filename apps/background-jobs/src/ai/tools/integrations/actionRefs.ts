import type { ActionRefChoice as ActionRefChoiceType, StoredActionRef } from "./types";
import { Array, Data, Option, Predicate, pipe } from "effect";
import { canonicalJsonText } from "#ai/approvals/canonicalJson";

export const ActionRefChoice = Data.taggedEnum<ActionRefChoiceType>();

const OFFERED_VARIANTS_LIMIT = 10;

interface ActionRefVariant {
  readonly ref: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly key: string;
}

const variantOf = ({ ref, args }: StoredActionRef): ActionRefVariant => {
  const record = Option.getOrElse(
    Option.liftPredicate(args, Predicate.isRecord),
    (): Readonly<Record<string, unknown>> => ({}),
  );

  return { ref, args: record, key: canonicalJsonText(record) };
};

export const chooseActionRef = (
  refs: ReadonlyArray<StoredActionRef>,
  requested: Option.Option<Readonly<Record<string, unknown>>>,
) => {
  const variants = pipe(
    refs,
    Array.map(variantOf),
    Array.dedupeWith((left: ActionRefVariant, right: ActionRefVariant) => left.key === right.key),
  );
  const offered = Array.map(Array.take(variants, OFFERED_VARIANTS_LIMIT), ({ args }) => args);
  const matching = Option.match(requested, {
    onNone: () => variants,
    onSome: (args) => Array.filter(variants, ({ key }) => key === canonicalJsonText(args)),
  });

  return Array.match(matching, {
    onEmpty: () => ActionRefChoice.NotOffered({ offered }),
    onNonEmpty: ([chosen, ...rest]) =>
      Array.isEmptyArray(rest)
        ? ActionRefChoice.Chosen({ ref: chosen.ref })
        : ActionRefChoice.Ambiguous({ offered }),
  });
};
