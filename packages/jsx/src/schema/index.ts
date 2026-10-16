import { Schema } from "effect";
import { ReintersectDocumentNodeSchema } from "./nodes";

/** Decodes an unknown value into a typed Reintersect document node. */
export const decodeReintersectDocumentNode = Schema.decodeUnknown(ReintersectDocumentNodeSchema);

export { REINTERSECT_PLAIN_DOCUMENT_NODE_TYPES, ReintersectDocumentNodeSchema } from "./nodes";
