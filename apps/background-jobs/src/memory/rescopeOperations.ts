import type { MemoryRecordOperation, MemoryScope } from "@reintersect/agent-memory";
import { scopeKey } from "@reintersect/agent-memory";
import { Array, Option } from "effect";

export interface Rescope {
  readonly from: MemoryScope;
  readonly to: MemoryScope;
}

export const rescopeOperations = (
  operations: ReadonlyArray<MemoryRecordOperation>,
  rescope: Rescope | undefined,
) =>
  Option.match(Option.fromNullable(rescope), {
    onNone: () => operations,
    onSome: ({ from, to }) =>
      Array.filterMap(operations, (operation) =>
        scopeKey(operation.memory.scope) === scopeKey(from)
          ? Option.some({ ...operation, memory: { ...operation.memory, scope: to } })
          : Option.none(),
      ),
  });
