import type { MemoryValidationPath } from "./invariants";
import type { MemoryChecked, MemoryResolutionContext } from "./resolve";
import type { MemoryScopeWire } from "./schemas";
import { Option } from "effect";
import { scopeHandleKey } from "./handles";
import { supersedesSubjectRoleFact } from "./invariants";
import { privateSourceScope, withinPrivateSource } from "./privateSource";
import { unresolved } from "./resolve";

export interface ResolveSupersedeTargetOptions {
  readonly context: MemoryResolutionContext;
  readonly handle: string;
  readonly wireScope: MemoryScopeWire;
  readonly aboutMemberHandle: string | null;
  readonly path: MemoryValidationPath;
  readonly alreadyClaimed: boolean;
}

export const resolveSupersedeTarget = ({
  context,
  handle,
  wireScope,
  aboutMemberHandle,
  path,
  alreadyClaimed,
}: ResolveSupersedeTargetOptions): MemoryChecked<string | null> => {
  const targetPath = [...path, "supersedes"];
  const resolution = context.registry.resolve("memory", handle);
  const memoryId = context.memoryIds.get(handle);

  if (Option.isNone(resolution) || resolution.value.kind !== "memory" || memoryId === undefined) {
    return unresolved({
      code: "unknown_memory_handle",
      path: targetPath,
      message: `"${handle}" is not one of the existing memories`,
    });
  }
  if (alreadyClaimed) {
    return unresolved({
      code: "supersede_duplicate_target",
      path: targetPath,
      message: "An existing memory is replaced by exactly one new memory",
    });
  }
  if (resolution.value.memory.status !== "current") {
    return unresolved({
      code: "supersede_target_retired",
      path: targetPath,
      message: "Only a current memory can be superseded",
    });
  }
  const targetScope = resolution.value.memory.scope;

  if (withinPrivateSource(context, wireScope) && !withinPrivateSource(context, targetScope)) {
    return privateSourceScope(targetPath);
  }

  const replacesRoleFact = supersedesSubjectRoleFact({
    scopeKind: wireScope.kind,
    subject: aboutMemberHandle,
    targetKind: resolution.value.memory.kind,
    targetMember: targetScope.kind === "member" ? targetScope.memberHandle : null,
  });

  if (!replacesRoleFact && scopeHandleKey(targetScope) !== scopeHandleKey(wireScope)) {
    return unresolved({
      code: "supersede_scope_mismatch",
      path: targetPath,
      message:
        "A superseding memory keeps the scope of the memory it replaces, unless a circle or workspace memory replaces its own subject's role fact",
    });
  }
  if (wireScope.kind === "member" && !context.ownerHandles.has(wireScope.memberHandle)) {
    return unresolved({
      code: "member_supersede_not_allowed",
      path: targetPath,
      message: "Only the owner's own memories can be replaced from this source",
    });
  }

  return { value: memoryId, issues: [] };
};
