import { FiberRef, Option, Schema } from "effect";

export const PRODUCT_HEADER = "x-reintersect-product";
export const ProductHeaderSchema = Schema.Literal("web", "mobile", "pwa", "desktop", "sdk");
export const AnalyticsProductSchema = Schema.Union(
  ProductHeaderSchema,
  Schema.Literal("mcp", "unknown"),
);
export type ProductHeader = typeof ProductHeaderSchema.Type;
export type AnalyticsProduct = typeof AnalyticsProductSchema.Type;
export const CurrentProduct = FiberRef.unsafeMake<AnalyticsProduct>("unknown");

export const normalizeProduct = (value: unknown): ProductHeader | "unknown" =>
  Schema.decodeUnknownOption(ProductHeaderSchema)(value).pipe(
    Option.getOrElse(() => "unknown" as const),
  );

export const mutationProduct = (args: unknown) =>
  Schema.decodeUnknownOption(
    Schema.Struct({ __reintersectProduct: Schema.optional(ProductHeaderSchema) }),
  )(args).pipe(
    Option.flatMap((value) => Option.fromNullable(value.__reintersectProduct)),
    Option.getOrElse(() => "unknown" as const),
  );
