export type { LogConfig } from "../../node_modules/@rocicorp/zero/out/otel/src/log-options";
export type { ReadonlyJSONValue } from "../../node_modules/@rocicorp/zero/out/shared/src/json";
export type { ViewChange } from "../../node_modules/@rocicorp/zero/out/zero-client/src/client/bindings";
export type {
  EntryList,
  Query,
} from "../../node_modules/@rocicorp/zero/out/zero-client/src/mod";
export type { AST } from "../../node_modules/@rocicorp/zero/out/zero-protocol/src/ast";
export type { PrimaryKey } from "../../node_modules/@rocicorp/zero/out/zero-protocol/src/primary-key";
export type { SchemaValue } from "../../node_modules/@rocicorp/zero/out/zero-schema/src/table-schema";
export type { ServerSchema } from "../../node_modules/@rocicorp/zero/out/zero-types/src/server-schema";
export type { Input } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/operator";
export type { SourceSchema } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/schema";
export type { Source } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/source";
export type { TableCRUD as ZeroTableCRUD } from "../../node_modules/@rocicorp/zero/out/zql/src/mutate/crud";
export type {
  DBConnection,
  DBTransaction,
} from "../../node_modules/@rocicorp/zero/out/zql/src/mutate/custom";
export type {
  MutatorDefinition,
  MutatorDefinitionFunction,
  MutatorDefinitionTypes,
} from "../../node_modules/@rocicorp/zero/out/zql/src/mutate/mutator";
export type { CustomQueryID } from "../../node_modules/@rocicorp/zero/out/zql/src/query/named";
export type {
  CommitListener,
  GotCallback,
  QueryDelegate,
} from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-delegate";
export type { QueryDefinitionFunction } from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-registry";
export { assert, unreachable } from "../../node_modules/@rocicorp/zero/out/shared/src/asserts";
export { getDocumentVisibilityWatcher } from "../../node_modules/@rocicorp/zero/out/shared/src/document-visible";
export { deepEqual } from "../../node_modules/@rocicorp/zero/out/shared/src/json";
export { createSilentLogContext } from "../../node_modules/@rocicorp/zero/out/shared/src/logging-test-utils";
export { must } from "../../node_modules/@rocicorp/zero/out/shared/src/must";
export { stringCompare } from "../../node_modules/@rocicorp/zero/out/shared/src/string-compare";
export { executePostgresQuery } from "../../node_modules/@rocicorp/zero/out/zero-server/src/pg-query-executor";
export { ZQLDatabase } from "../../node_modules/@rocicorp/zero/out/zero-server/src/zql-database";
export {
  makeAddChange,
  makeChildChange,
  makeEditChange,
  makeRemoveChange,
} from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/change";

// Zero's bundler inlines ChangeType constants (no change-type.js in the output),
// so we define and export them here for downstream consumers.
export const ChangeType = { ADD: 0, REMOVE: 1, EDIT: 2, CHILD: 3 } as const;
export { Join } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/join";
export { MemorySource } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/memory-source";
export { MemoryStorage } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/memory-storage";
export { skipYields } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/skip-yields";
export {
  makeSourceChangeAdd,
  makeSourceChangeEdit,
  makeSourceChangeRemove,
} from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/source";
export { consume } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/stream";
export { Take } from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/take";
export {
  applyChange,
  idSymbol,
  refCountSymbol,
} from "../../node_modules/@rocicorp/zero/out/zql/src/ivm/view-apply-change";
export { QueryDelegateBase } from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-delegate-base";
export { newQuery } from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-impl";
export { asQueryInternals } from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-internals";
export {
  addContextToQuery,
  defineQuery,
} from "../../node_modules/@rocicorp/zero/out/zql/src/query/query-registry";
