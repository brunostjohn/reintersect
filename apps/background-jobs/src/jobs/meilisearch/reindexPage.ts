import { Array, Option, pipe } from "effect";

export const REINDEX_PAGE_SIZE = 250;

export interface UnbuildableDocument {
  readonly id: string;
  readonly errorTag: string;
}

export interface ReindexDocumentsPage<TDocument extends { readonly id: string }> {
  readonly documents: ReadonlyArray<TDocument>;
  readonly nextCursor: Option.Option<string>;
  readonly skipped: ReadonlyArray<UnbuildableDocument>;
}

export const getReindexWhere = (cursor: Option.Option<string>) =>
  pipe(
    cursor,
    Option.map((id) => ({ id: { gt: id } })),
    Option.getOrUndefined,
  );

export const getNextReindexCursor = <Row extends { readonly id: string }>(
  rows: ReadonlyArray<Row>,
) =>
  rows.length === REINDEX_PAGE_SIZE
    ? pipe(
        rows,
        Array.last,
        Option.map(({ id }) => id),
      )
    : Option.none();
