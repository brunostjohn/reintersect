import { Array, Option, pipe, Schema } from "effect";

export const PageCursor = Schema.compose(
  Schema.StringFromBase64Url,
  Schema.parseJson(Schema.Struct({ at: Schema.NullOr(Schema.Date), id: Schema.String })),
);

export type PageCursor = typeof PageCursor.Type;

export const PaginationFields = {
  after: Schema.optional(PageCursor),
  limit: Schema.optionalWith(Schema.Int.pipe(Schema.between(1, 100)), { default: () => 50 }),
};

interface PageOptions<A> {
  readonly rows: ReadonlyArray<A>;
  readonly limit: number;
  readonly keyOf: (row: A) => PageCursor;
}

export const paginate = <A>({ rows, limit, keyOf }: PageOptions<A>) => ({
  items: Array.take(rows, limit),
  nextCursor: pipe(
    Array.get(rows, limit - 1),
    Option.filter(() => rows.length > limit),
    Option.map((row) => Schema.encodeSync(PageCursor)(keyOf(row))),
    Option.getOrNull,
  ),
});
