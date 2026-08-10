import type { Query } from "@reintersect/database/zero";
import { Schema } from "effect";

export const PaginationDir = Schema.Union(Schema.Literal("forward"), Schema.Literal("backward"));
export type PaginationDir = typeof PaginationDir.Type;

export const PaginationCursor = Schema.NullOr(
  Schema.Struct({
    id: Schema.optional(Schema.NullOr(Schema.String)),
    sortPath: Schema.optional(Schema.String),
    createdAt: Schema.optional(Schema.Number),
  }),
);
export type PaginationCursor = typeof PaginationCursor.Type;

export const PaginationArgs = Schema.Struct({
  limit: Schema.Number,
  dir: PaginationDir,
  start: Schema.optional(PaginationCursor),
});
export type PaginationArgs = typeof PaginationArgs.Type;

export const OptionalPaginationArgs = Schema.Struct({
  limit: Schema.optional(Schema.Number),
  dir: Schema.optional(PaginationDir),
  start: Schema.optional(PaginationCursor),
});
export type OptionalPaginationArgs = typeof OptionalPaginationArgs.Type;

export const WithPagination =
  (options?: { optional?: boolean }) =>
  <A, I, R>(
    self: Schema.Schema<A, I, R>,
  ): Schema.Schema<
    A & (typeof options extends { optional: true } ? OptionalPaginationArgs : PaginationArgs),
    I & (typeof options extends { optional: true } ? OptionalPaginationArgs : PaginationArgs),
    R
  > => {
    const paginationSchema = options?.optional ? OptionalPaginationArgs : PaginationArgs;
    return Schema.extend(self, paginationSchema) as any;
  };

type OrderableQuery<TTable extends string> = Query<TTable, any, any> & {
  orderBy(field: string, dir: "asc" | "desc"): any;
  limit(n: number): any;
  start(cursor: Record<string, unknown>, options?: { inclusive?: boolean }): any;
};

const toStartRow = (start: NonNullable<PaginationCursor>) =>
  Object.fromEntries(
    Object.entries(start).filter(([, value]) => value !== undefined && value !== null),
  );

interface PaginateOptions {
  limit: number;
  dir: PaginationDir;
  start?: PaginationCursor;
  orderBy?: string;
}

interface PaginateOptionalOptions {
  limit?: number;
  dir?: PaginationDir;
  start?: PaginationCursor;
  orderBy?: string;
}

export const paginate = <TTable extends string, Q extends OrderableQuery<TTable>>(
  query: Q,
  args: PaginateOptions,
): Q => {
  const { limit, dir, start, orderBy = "createdAt" } = args;
  const order = dir === "forward" ? "asc" : "desc";
  const limited = query.orderBy(orderBy, order).limit(limit);

  if (start?.id) {
    return limited.start(toStartRow(start)) as Q;
  }

  return limited as Q;
};

export const paginateOptional = <TTable extends string, Q extends OrderableQuery<TTable>>(
  query: Q,
  args: PaginateOptionalOptions,
): Q => {
  const { limit, dir, start, orderBy = "createdAt" } = args;

  if (!(limit && dir)) {
    return query.orderBy(orderBy, "desc") as Q;
  }

  const order = dir === "forward" ? "asc" : "desc";
  const limited = query.orderBy(orderBy, order).limit(limit);

  if (start?.id) {
    return limited.start(toStartRow(start)) as Q;
  }

  return limited as Q;
};
