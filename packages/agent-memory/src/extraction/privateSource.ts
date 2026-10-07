import type { MemoryScopeHandle } from "#source/types";
import type { MemoryValidationPath } from "./invariants";
import type { MemoryChecked, MemoryResolutionContext } from "./resolve";
import type { MemoryScopeWire } from "./schemas";
import { Array } from "effect";
import { memoryValidationIssue } from "./invariants";

export const isPrivateSource = (context: MemoryResolutionContext) =>
  context.source.mode.privateSource === true;

export const isPrimaryCircle = (context: MemoryResolutionContext, circleHandle: string) =>
  Array.some(
    context.source.circles,
    (circle) => circle.handle === circleHandle && circle.isPrimary,
  );

export const withinPrivateSource = (
  context: MemoryResolutionContext,
  scope: MemoryScopeWire | MemoryScopeHandle,
) =>
  !isPrivateSource(context) ||
  scope.kind === "member" ||
  (scope.kind === "circle" && isPrimaryCircle(context, scope.circleHandle));

export const privateSourceScope = (path: MemoryValidationPath): MemoryChecked<null> => ({
  value: null,
  issues: [
    memoryValidationIssue({
      code: "private_source_scope",
      path,
      message:
        "This source is private, so its memories stay in member scope or in the circle the source belongs to",
    }),
  ],
});
