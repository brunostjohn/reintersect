import type { Query } from "@reintersect/database/zero";
import { ULID_LENGTH, withUlidTimestamp } from "@reintersect/database/ulid";
import { Array, Schema } from "effect";

export const PaginationDir = Schema.Union(Schema.Literal("forward"), Schema.Literal("backward"));
export type PaginationDir = typeof PaginationDir.Type;

export const PaginationCursor = Schema.NullOr(
  Schema.Struct({
    id: Schema.optional(Schema.NullOr(Schema.String)),
    activitySortPath: Schema.optional(Schema.String),
    sortPath: Schema.optional(Schema.String),
    createdAt: Schema.optional(Schema.Number),
    startMs: Schema.optional(Schema.Number),
    seq: Schema.optional(Schema.Number),
    lastMessageAt: Schema.optional(Schema.Number),
    lastParticipatedAt: Schema.optional(Schema.Number),
    lastAppActivityAt: Schema.optional(Schema.Number),
    phaseRank: Schema.optional(Schema.Number),
    lastActivityAt: Schema.optional(Schema.Number),
    at: Schema.optional(Schema.Number),
    occurredAt: Schema.optional(Schema.Number),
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

type OrderedQuery<TTable extends string> = Query<TTable, any, any>;

type OrderableQuery<TTable extends string> = OrderedQuery<TTable> & {
  orderBy(field: string, dir: "asc" | "desc"): any;
  limit(n: number): any;
  start(cursor: Record<string, unknown>, options?: { inclusive?: boolean }): any;
};

const toStartRow = (start: NonNullable<PaginationCursor>) =>
  Object.fromEntries(
    Object.entries(start).filter(([, value]) => value !== undefined && value !== null),
  );

interface PaginateOptions {
  inclusive?: boolean;
  limit: number;
  dir: PaginationDir;
  start?: PaginationCursor;
  orderBy?: string | readonly string[];
}

interface PaginateOptionalOptions {
  limit?: number;
  dir?: PaginationDir;
  start?: PaginationCursor;
  orderBy?: string;
}

interface InterpolateUlidStartRowOptions {
  index: number;
  count: number;
  firstRowMs: number;
  lastRowMs: number;
}

export interface UlidStartRow {
  id: string;
  sortPath: string;
}

export const interpolateUlidStartRow = ({
  index,
  count,
  firstRowMs,
  lastRowMs,
}: InterpolateUlidStartRowOptions): UlidStartRow | null => {
  if (count <= 0 || index <= 0) return null;
  if (!(Number.isFinite(firstRowMs) && Number.isFinite(lastRowMs))) return null;
  const fraction = Math.min(1, index / count);
  const target = firstRowMs + fraction * (lastRowMs - firstRowMs);
  const lower = Math.min(firstRowMs, lastRowMs);
  const upper = Math.max(firstRowMs, lastRowMs);
  const clamped = Math.round(Math.min(upper, Math.max(lower, target)));
  if (clamped < 0) return null;
  const boundary = lastRowMs < firstRowMs ? "Z" : "0";
  const ulid = withUlidTimestamp(boundary.repeat(ULID_LENGTH), clamped);
  return { id: ulid, sortPath: ulid };
};

export interface TimeStartRow {
  id: string;
  createdAt: number;
}

export const interpolateTimeStartRow = ({
  index,
  count,
  firstRowMs,
  lastRowMs,
}: InterpolateUlidStartRowOptions): TimeStartRow | null => {
  if (count <= 0 || index <= 0) return null;
  if (!(Number.isFinite(firstRowMs) && Number.isFinite(lastRowMs))) return null;
  const fraction = Math.min(1, index / count);
  const target = firstRowMs + fraction * (lastRowMs - firstRowMs);
  const lower = Math.min(firstRowMs, lastRowMs);
  const upper = Math.max(firstRowMs, lastRowMs);
  const clamped = Math.round(Math.min(upper, Math.max(lower, target)));
  if (clamped < 0) return null;
  const id = lastRowMs < firstRowMs ? "\uffff" : "\u0000";
  return { id, createdAt: clamped };
};

export const paginate = <TTable extends string, Q extends OrderableQuery<TTable>>(
  query: Q,
  args: PaginateOptions,
): Q => {
  const { limit, dir, start, orderBy = "createdAt" } = args;
  const order = dir === "forward" ? "asc" : "desc";
  const unordered: OrderedQuery<TTable> = query;
  const limited = Array.reduce(Array.ensure(orderBy), unordered, (ordered, column) =>
    ordered.orderBy(column, order),
  ).limit(limit);

  if (start?.id) {
    return limited.start(toStartRow(start), { inclusive: args.inclusive ?? false }) as Q;
  }

  return limited as Q;
};

export const PAGINATE_OPTIONAL_DEFAULT_LIMIT = 100;

export const paginateOptional = <TTable extends string, Q extends OrderableQuery<TTable>>(
  query: Q,
  args: PaginateOptionalOptions,
): Q => {
  const {
    limit = PAGINATE_OPTIONAL_DEFAULT_LIMIT,
    dir = "backward",
    start,
    orderBy = "createdAt",
  } = args;
  const order = dir === "forward" ? "asc" : "desc";
  const limited = query.orderBy(orderBy, order).limit(limit);

  if (start?.id) {
    return limited.start(toStartRow(start)) as Q;
  }

  return limited as Q;
};
