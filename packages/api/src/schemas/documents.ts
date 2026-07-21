import type { ReintersectDocument, ReintersectJsonValue } from "./types";
import { Schema } from "effect";

/** Recursive schema for JSON-safe values carried by a document. */
export const ReintersectJsonValueSchema: Schema.Schema<ReintersectJsonValue> = Schema.suspend(() =>
  Schema.Union(
    Schema.String,
    Schema.JsonNumber,
    Schema.Boolean,
    Schema.Null,
    Schema.Array(ReintersectJsonValueSchema),
    Schema.Record({ key: Schema.String, value: ReintersectJsonValueSchema }),
  ),
);

/**
 * Schema for a structured Reintersect document accepted by reply mutations.
 * JSX documents are rendered into this form automatically by the SDK.
 */
export const ReintersectDocumentSchema: Schema.Schema<ReintersectDocument> = Schema.Record({
  key: Schema.String,
  value: ReintersectJsonValueSchema,
});
