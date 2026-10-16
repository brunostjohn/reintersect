import { Data, Schema } from "effect";

/** Schema for the property/index path attached to a document-rendering error. */
export const ReintersectDocumentErrorPathSchema = Schema.Data(
  Schema.Array(Schema.Union(Schema.String, Schema.JsonNumber)),
);

/** A precise location within an authored document. */
export type ReintersectDocumentErrorPath = Schema.Schema.Type<
  typeof ReintersectDocumentErrorPathSchema
>;

export const errorFields = (message: string, path: ReadonlyArray<string | number>) => ({
  message,
  path: Data.array(path),
});
