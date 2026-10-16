import type { BlockUiDocument, BlockUiMark, BlockUiNode } from "./types.ts";
import { Array, Schema } from "effect";
import { BlockRootAttrsSchema } from "./attrs";
import { blockUiNodeIssues } from "./issues.ts";

const AttrsSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const BlockUiMarkSchema: Schema.Schema<BlockUiMark> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(AttrsSchema),
}).annotations({ identifier: "BlockUiMark" });

export const BlockUiNodeSchema: Schema.Schema<BlockUiNode> = Schema.Struct({
  type: Schema.String,
  attrs: Schema.optional(AttrsSchema),
  content: Schema.optional(Schema.Array(Schema.suspend(() => BlockUiNodeSchema))),
  marks: Schema.optional(Schema.Array(BlockUiMarkSchema)),
  text: Schema.optional(Schema.String),
}).annotations({ identifier: "BlockUiNode" });

export const BlockUiEnvelopeSchema: Schema.Schema<BlockUiDocument> = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: BlockRootAttrsSchema,
  content: Schema.Array(BlockUiNodeSchema),
}).annotations({ identifier: "BlockUiDocument" });

export const BlockUiDocumentSchema = BlockUiEnvelopeSchema.pipe(
  Schema.filter((document) => {
    const issues = blockUiNodeIssues(document);

    return Array.isEmptyReadonlyArray(issues)
      ? undefined
      : Array.map(issues, ({ path, message }) => ({ path, message }));
  }),
);
