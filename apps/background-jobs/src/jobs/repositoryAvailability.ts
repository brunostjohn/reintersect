import { Array, HashMap, HashSet, Option, pipe } from "effect";

export const MAX_REPOSITORY_RENAMES_PER_SWEEP = 50;

export interface InstalledRepository {
  readonly repositoryId: string;
  readonly fullName: string;
}

export interface RepositoryAvailabilityRow {
  readonly id: string;
  readonly repositoryId: string | null;
  readonly repositoryAvailable: boolean;
}

export interface RepositoryNameRow {
  readonly id: string;
  readonly repositoryId: string | null;
  readonly repositoryFullName: string | null;
}

export interface RepositoryRename {
  readonly repositoryId: string;
  readonly repositoryFullName: string;
}

const installedIdsOf = (repositories: ReadonlyArray<InstalledRepository>) =>
  HashSet.fromIterable(Array.map(repositories, ({ repositoryId }) => repositoryId));

const scopedRows = <Row extends { readonly repositoryId: string | null }>(
  rows: ReadonlyArray<Row>,
) =>
  Array.filterMap(rows, (row) =>
    pipe(
      Option.fromNullable(row.repositoryId),
      Option.map((repositoryId) => ({ ...row, repositoryId })),
    ),
  );

export const planRepositoryAvailability = ({
  repositories,
  rows,
}: {
  readonly repositories: ReadonlyArray<InstalledRepository>;
  readonly rows: ReadonlyArray<RepositoryAvailabilityRow>;
}) => {
  const installedIds = installedIdsOf(repositories);
  const scoped = scopedRows(rows);
  const [missing, present] = Array.partition(scoped, ({ repositoryId }) =>
    HashSet.has(installedIds, repositoryId),
  );

  return {
    availableRepositoryIds: Array.dedupe(Array.map(present, ({ repositoryId }) => repositoryId)),
    unavailableRepositoryIds: Array.dedupe(Array.map(missing, ({ repositoryId }) => repositoryId)),
    changedRowIds: pipe(
      scoped,
      Array.filter(
        ({ repositoryAvailable, repositoryId }) =>
          repositoryAvailable !== HashSet.has(installedIds, repositoryId),
      ),
      Array.map(({ id }) => id),
    ),
  };
};

export const planRepositoryRenames = ({
  repositories,
  rows,
}: {
  readonly repositories: ReadonlyArray<InstalledRepository>;
  readonly rows: ReadonlyArray<RepositoryNameRow>;
}) => {
  const nameByRepositoryId = HashMap.fromIterable(
    Array.map(repositories, ({ fullName, repositoryId }) => [repositoryId, fullName] as const),
  );
  const staleRows = Array.filterMap(scopedRows(rows), (row) =>
    pipe(
      HashMap.get(nameByRepositoryId, row.repositoryId),
      Option.filter((fullName) => fullName !== row.repositoryFullName),
      Option.map((repositoryFullName) => ({ ...row, repositoryFullName })),
    ),
  );
  const renames = pipe(
    staleRows,
    Array.map(
      ({ repositoryFullName, repositoryId }): RepositoryRename => ({
        repositoryFullName,
        repositoryId,
      }),
    ),
    Array.dedupeWith((left, right) => left.repositoryId === right.repositoryId),
    Array.take(MAX_REPOSITORY_RENAMES_PER_SWEEP),
  );
  const renamedIds = HashSet.fromIterable(Array.map(renames, ({ repositoryId }) => repositoryId));

  return {
    renames,
    changedRowIds: pipe(
      staleRows,
      Array.filter(({ repositoryId }) => HashSet.has(renamedIds, repositoryId)),
      Array.map(({ id }) => id),
    ),
  };
};
