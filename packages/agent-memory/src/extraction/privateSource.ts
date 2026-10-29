import type { MemoryScopeHandle } from "#source/types";
import type { MemoryValidationIssue, MemoryValidationPath } from "./invariants";
import type { MemoryChecked, MemoryResolutionContext } from "./resolve";
import type { MemoryScopeWire, MemoryWire } from "./schemas";
import { HandleSchema } from "@reintersect/effect/utils/handleRegistry";
import { Array, Option, pipe } from "effect";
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

export interface RemapPrivateSourceMemoryOptions {
  readonly context: MemoryResolutionContext;
  readonly item: MemoryWire;
  readonly path: MemoryValidationPath;
}

export interface RemappedPrivateSourceMemory {
  readonly item: Option.Option<MemoryWire>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

const primaryCircleHandle = (context: MemoryResolutionContext) =>
  pipe(
    Array.findFirst(context.source.circles, ({ isPrimary }) => isPrimary),
    Option.map(({ handle }) => HandleSchema.make(handle)),
  );

const intoPrimaryCircle = ({
  context,
  item,
  path,
}: RemapPrivateSourceMemoryOptions): RemappedPrivateSourceMemory =>
  Option.match(primaryCircleHandle(context), {
    onNone: () => ({
      item: Option.none(),
      issues: [
        memoryValidationIssue({
          code: "private_source_dropped",
          path: [...path, "scope"],
          message:
            "This source is private and offers no circle, so a workspace or repository memory is dropped",
        }),
      ],
    }),
    onSome: (circleHandle) => ({
      item: Option.some<MemoryWire>({ ...item, scope: { kind: "circle", circleHandle } }),
      issues: [
        memoryValidationIssue({
          code: "private_source_rescoped",
          path: [...path, "scope"],
          message:
            "This source is private, so a workspace or repository memory is kept in the circle the source belongs to",
        }),
      ],
    }),
  });

const supersedesOutside = (context: MemoryResolutionContext, item: MemoryWire) =>
  item.operation === "supersede" &&
  pipe(
    Option.fromNullable(item.supersedes),
    Option.flatMap((handle) => context.registry.resolve("memory", handle)),
    Option.exists(
      (resolution) =>
        resolution.kind === "memory" && !withinPrivateSource(context, resolution.memory.scope),
    ),
  );

interface AddedInsteadOptions {
  readonly context: MemoryResolutionContext;
  readonly path: MemoryValidationPath;
  readonly remapped: RemappedPrivateSourceMemory;
}

const addedInsteadOfOutside = ({ context, path, remapped }: AddedInsteadOptions) =>
  pipe(
    remapped.item,
    Option.filter((item) => supersedesOutside(context, item)),
    Option.match({
      onNone: () => remapped,
      onSome: (item): RemappedPrivateSourceMemory => ({
        item: Option.some<MemoryWire>({ ...item, operation: "add", supersedes: null }),
        issues: [
          ...remapped.issues,
          memoryValidationIssue({
            code: "private_source_supersede_outside",
            path: [...path, "supersedes"],
            message:
              "This source is private, so it never replaces a memory outside it; the memory is added instead",
          }),
        ],
      }),
    }),
  );

export const remapPrivateSourceMemory = ({
  context,
  item,
  path,
}: RemapPrivateSourceMemoryOptions): RemappedPrivateSourceMemory => {
  if (!isPrivateSource(context)) return { item: Option.some(item), issues: [] };

  const remapped =
    item.scope.kind === "workspace" || item.scope.kind === "repository"
      ? intoPrimaryCircle({ context, item, path })
      : { item: Option.some(item), issues: Array.empty<MemoryValidationIssue>() };

  return addedInsteadOfOutside({ context, path, remapped });
};
