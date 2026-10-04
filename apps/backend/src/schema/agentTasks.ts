import { Schema } from "effect";

export const AgentTaskChunksQuerySchema = Schema.Struct({
  afterCursor: Schema.optional(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative())),
});

export const AgentTaskOutputPageSchema = Schema.Struct({
  chunks: Schema.Array(
    Schema.Struct({
      cursor: Schema.NonNegativeInt,
      stream: Schema.Literal("Stdout", "Stderr"),
      content: Schema.String,
    }),
  ),
  cursor: Schema.NonNegativeInt,
  hasMore: Schema.Boolean,
});
