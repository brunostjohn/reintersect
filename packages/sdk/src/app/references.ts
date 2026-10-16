import type {
  ReintersectAppReferenceResolveDataSchema,
  ReintersectAppReferenceResolveItemSchema,
  ReintersectAppReferenceSearchDataSchema,
} from "@reintersect/api/apps";
import type { DeliveryContext } from "./context";
import type { ReferenceSpec } from "./specTypes";
import { Array, Cause, Effect, Option, Schema } from "effect";
import { pieceServices } from "./context";
import { ReintersectAppPieceUnknownError } from "./errors";
import { invokeHandler } from "./handlers";
import { findBlock, renderBlock } from "./interactive";
import { decodeOutcome } from "./outcomes";

type ResolveItem = typeof ReintersectAppReferenceResolveItemSchema.Type;

const StatusSchema = Schema.Struct({ state: Schema.String, label: Schema.String });

const ResolutionSchema = Schema.Union(
  Schema.Struct({ access: Schema.Literal("unauthorized", "forbidden", "notFound") }),
  Schema.Struct({
    externalId: Schema.String,
    title: Schema.String,
    summary: Schema.optional(Schema.String),
    visibility: Schema.optional(Schema.Literal("public", "restricted")),
    subtitle: Schema.optional(Schema.String),
    icon: Schema.optional(Schema.String),
    status: Schema.optional(StatusSchema),
    updatedAt: Schema.optional(Schema.Union(Schema.String, Schema.DateFromSelf)),
    block: Schema.optional(
      Schema.Struct({ props: Schema.Unknown, state: Schema.optional(Schema.Unknown) }),
    ),
  }),
);

const SearchItemsSchema = Schema.Array(
  Schema.Struct({
    url: Schema.String,
    title: Schema.String,
    subtitle: Schema.optional(Schema.String),
    status: Schema.optional(StatusSchema),
  }),
);

const unknownPiece = (piece: "reference" | "pattern" | "search", pieceName: string) =>
  new ReintersectAppPieceUnknownError({
    message: `This app has no ${piece} named "${pieceName}".`,
    piece,
    pieceName,
  });

const findReference = (delivery: DeliveryContext, kind: string) =>
  Option.match(
    Array.findFirst(delivery.app.references, (reference) => reference.kind === kind),
    {
      onNone: () => Effect.fail(unknownPiece("reference", kind)),
      onSome: Effect.succeed,
    },
  );

const previewOf = (
  delivery: DeliveryContext,
  reference: ReferenceSpec,
  block: { readonly props: unknown; readonly state?: unknown },
) =>
  Effect.flatMap(findBlock(delivery, reference.block?.type ?? ""), (spec) =>
    renderBlock(delivery, spec, { props: block.props, state: block.state ?? spec.initialState }),
  );

const resolveItem = Effect.fn("ReintersectApp.resolveReference")(function* (
  delivery: DeliveryContext,
  item: ResolveItem,
) {
  const reference = yield* findReference(delivery, item.kind);

  if (!Object.hasOwn(reference.patterns, item.patternId)) {
    return yield* unknownPiece("pattern", `${item.kind}.${item.patternId}`);
  }

  const services = yield* pieceServices(delivery, reference);
  const handler = `Reference "${reference.kind}" resolve`;
  const result = yield* invokeHandler(handler, () =>
    reference.resolve({
      ...services,
      patternId: item.patternId,
      params: item.params,
      url: new URL(item.url),
    }),
  );
  const resolution = yield* decodeOutcome(ResolutionSchema, result, handler);

  if ("access" in resolution) return { url: item.url, access: resolution.access };

  const block =
    resolution.block === undefined
      ? undefined
      : yield* previewOf(delivery, reference, resolution.block);

  return {
    url: item.url,
    access: "granted" as const,
    visibility: resolution.visibility ?? "restricted",
    externalId: resolution.externalId,
    title: resolution.title,
    summary: resolution.summary ?? resolution.title,
    subtitle: resolution.subtitle,
    icon: resolution.icon,
    status: resolution.status,
    updatedAt: resolution.updatedAt === undefined ? undefined : new Date(resolution.updatedAt),
    block,
  };
});

export const referenceResolve = (
  delivery: DeliveryContext,
  data: typeof ReintersectAppReferenceResolveDataSchema.Type,
) =>
  Effect.forEach(
    data.items,
    (item) =>
      resolveItem(delivery, item).pipe(
        Effect.catchAllCause((cause) =>
          Cause.isInterrupted(cause)
            ? Effect.failCause(cause)
            : Effect.logError(`Resolving ${item.url} failed`, cause).pipe(
                Effect.as({ url: item.url, access: "unavailable" as const }),
              ),
        ),
      ),
    { concurrency: 4 },
  ).pipe(Effect.map((items) => ({ items })));

export const referenceSearch = Effect.fn("ReintersectApp.referenceSearch")(function* (
  delivery: DeliveryContext,
  data: typeof ReintersectAppReferenceSearchDataSchema.Type,
) {
  const reference = yield* findReference(delivery, data.kind);
  const search = yield* Option.match(Option.fromNullable(reference.search), {
    onNone: () => Effect.fail(unknownPiece("search", reference.kind)),
    onSome: Effect.succeed,
  });
  const services = yield* pieceServices(delivery, reference);

  const handler = `Reference "${reference.kind}" search`;
  const result = yield* invokeHandler(handler, () =>
    search.search({ ...services, query: data.query, limit: data.limit }),
  );
  const items = yield* decodeOutcome(SearchItemsSchema, result, handler);

  return { items: Array.take(items, data.limit) };
});
