import type { CallDebriefAnnotation } from "#schema/debrief";
import type { CallDebriefDrop, CallDebriefDropReason } from "./types";
import { Array, Option, Order, pipe } from "effect";
import { CALL_DEBRIEF_LIMITS, CALL_DEBRIEF_MEMORY_CITE_PREFIX } from "#schema/debrief";
import { callDebriefRef } from "./refs";

export interface KeptAnnotation {
  readonly index: number;
  readonly annotation: CallDebriefAnnotation;
}

export interface AnnotationFold {
  readonly kept: readonly KeptAnnotation[];
  readonly drops: readonly CallDebriefDrop[];
}

export const EMPTY_ANNOTATION_FOLD: AnnotationFold = { kept: [], drops: [] };

const BY_INDEX = Order.mapInput(Order.number, ({ index }: CallDebriefDrop) => index);

export const annotationDrop = (index: number, reason: CallDebriefDropReason): CallDebriefDrop => ({
  line: "annotation",
  index,
  reason,
});

export const withDrop = (fold: AnnotationFold, drop: CallDebriefDrop): AnnotationFold => ({
  ...fold,
  drops: [...fold.drops, drop],
});

const memoryKey = ({ cites }: CallDebriefAnnotation) =>
  pipe(
    cites,
    Array.filter((cite) => cite.startsWith(CALL_DEBRIEF_MEMORY_CITE_PREFIX)),
    Array.sort(Order.string),
    Array.join(" "),
  );

const onNextStep = ({ annotation }: KeptAnnotation) => annotation.target._tag === "nextStep";

const sameTarget = (left: CallDebriefAnnotation, right: CallDebriefAnnotation) =>
  callDebriefRef(left.target) === callDebriefRef(right.target);

export const keepAnnotation = (fold: AnnotationFold, entry: KeptAnnotation): AnnotationFold => {
  if (Array.some(fold.kept, ({ annotation }) => sameTarget(annotation, entry.annotation))) {
    return withDrop(fold, annotationDrop(entry.index, "duplicate_target"));
  }

  const key = memoryKey(entry.annotation);
  const sameMemory = Array.findFirstIndex(
    fold.kept,
    ({ annotation }) => memoryKey(annotation) === key,
  );

  return Option.match(sameMemory, {
    onNone: () =>
      fold.kept.length >= CALL_DEBRIEF_LIMITS.annotations
        ? withDrop(fold, annotationDrop(entry.index, "over_capacity"))
        : { ...fold, kept: [...fold.kept, entry] },
    onSome: (position) => {
      const existing = Array.unsafeGet(fold.kept, position);

      if (onNextStep(existing) || !onNextStep(entry)) {
        return withDrop(fold, annotationDrop(entry.index, "duplicate_memory"));
      }

      return {
        kept: Array.replace(fold.kept, position, entry),
        drops: [...fold.drops, annotationDrop(existing.index, "duplicate_memory")],
      };
    },
  });
};

export const settleAnnotations = ({ kept, drops }: AnnotationFold) => ({
  annotations: Array.map(kept, ({ annotation }) => annotation),
  drops: Array.sort(drops, BY_INDEX),
});
