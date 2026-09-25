import type { TransformTarget } from "./types";
import { Effect } from "effect";
import { transformTargetId } from "./types";

export const targetAnnotations = (target: TransformTarget) => ({
  operation: "transform-image",
  targetId: transformTargetId(target),
  targetKind: target._tag,
});

export const logTransformSkip = (target: TransformTarget, reason: string) =>
  Effect.logInfo("Skipped an image transform", { ...targetAnnotations(target), reason });

export const logStaleTransformWrite = (target: TransformTarget, matched: number) =>
  Effect.logInfo("Discarded a stale image transform write", targetAnnotations(target)).pipe(
    Effect.when(() => matched === 0),
  );
