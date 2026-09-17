import type { MemoryScope } from "#schema/index";
import { scopeKey } from "#schema/index";

export interface MemoryRetrievalFilterOptions {
  readonly entities?: ReadonlyArray<string>;
  readonly neighbours?: ReadonlyArray<string>;
  readonly nowEpochSeconds: number;
  readonly orgId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface MemoryDedupFilterOptions {
  readonly orgId: string;
  readonly scopeKey: string;
}

export const memoryScopeFilter = (scopes: ReadonlyArray<MemoryScope>) =>
  `scopeKey IN ${JSON.stringify(scopes.map(scopeKey))}`;

export const memoryEntityFilter = (entities: ReadonlyArray<string>) =>
  `entities IN ${JSON.stringify(entities)}`;

export const memoryNeighbourFilter = (names: ReadonlyArray<string>) =>
  `_foreign(entityIds, neighbours IN ${JSON.stringify(names)})`;

export const memoryRetrievalFilter = ({
  entities,
  neighbours,
  nowEpochSeconds,
  orgId,
  scopes,
}: MemoryRetrievalFilterOptions) => {
  const clauses = [
    `orgId = ${JSON.stringify(orgId)}`,
    memoryScopeFilter(scopes),
    `status = ${JSON.stringify("current")}`,
    `validUntil > ${nowEpochSeconds}`,
    ...(entities === undefined || entities.length === 0 ? [] : [memoryEntityFilter(entities)]),
    ...(neighbours === undefined || neighbours.length === 0
      ? []
      : [memoryNeighbourFilter(neighbours)]),
  ];

  return clauses.join(" AND ");
};

export const memoryDedupFilter = ({ orgId, scopeKey: key }: MemoryDedupFilterOptions) =>
  `orgId = ${JSON.stringify(orgId)} AND scopeKey = ${JSON.stringify(key)}`;
