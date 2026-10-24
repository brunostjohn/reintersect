import type { MemoryScope } from "#schema/index";
import { scopeKey } from "#schema/index";

export interface MemoryRetrievalFilterOptions {
  readonly entities?: ReadonlyArray<string>;
  readonly entityIds?: ReadonlyArray<string>;
  readonly nowEpochSeconds: number;
  readonly orgId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface MemoryDedupFilterOptions {
  readonly orgId: string;
  readonly scopeKey: string;
}

export interface JoinEntityFilterOptions {
  readonly orgId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly seeds: ReadonlyArray<string>;
}

export const memoryScopeFilter = (scopes: ReadonlyArray<MemoryScope>) =>
  `scopeKey IN ${JSON.stringify(scopes.map(scopeKey))}`;

export const memoryEntityFilter = (entities: ReadonlyArray<string>) =>
  `entities IN ${JSON.stringify(entities)}`;

export const memoryEntityIdFilter = (entityIds: ReadonlyArray<string>) =>
  `entityIds IN ${JSON.stringify(entityIds)}`;

export const memoryRetrievalFilter = ({
  entities,
  entityIds,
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
    ...(entityIds === undefined || entityIds.length === 0 ? [] : [memoryEntityIdFilter(entityIds)]),
  ];

  return clauses.join(" AND ");
};

export const memoryDedupFilter = ({ orgId, scopeKey: key }: MemoryDedupFilterOptions) =>
  `orgId = ${JSON.stringify(orgId)} AND scopeKey = ${JSON.stringify(key)}`;

export const joinEntityFilter = ({ orgId, scopes, seeds }: JoinEntityFilterOptions) =>
  `orgId = ${JSON.stringify(orgId)} AND ${memoryScopeFilter(scopes)} AND neighbours IN ${JSON.stringify(seeds)}`;
