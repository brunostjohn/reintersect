import type { AgentTaskPartChunkPartsPayload } from "@reintersect/database";
import { Predicate, Schema } from "effect";

const AgentTaskPart = Schema.declare(
  (input: unknown): input is AgentTaskPartChunkPartsPayload[number] =>
    Predicate.isRecord(input) && Predicate.isString(input.type),
  {
    identifier: "AgentTaskPart",
    description: "AI SDK UI message part recorded for an agent task.",
    jsonSchema: {
      type: "object",
      required: ["type"],
      properties: { type: { type: "string" } },
    },
  },
);

export const AgentTaskChunksQuerySchema = Schema.Struct({
  afterCursor: Schema.optional(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative())),
});

export const AgentTaskPartsPageSchema = Schema.Struct({
  chunks: Schema.Array(
    Schema.Struct({ cursor: Schema.NonNegativeInt, parts: Schema.Array(AgentTaskPart) }),
  ),
  cursor: Schema.NonNegativeInt,
  hasMore: Schema.Boolean,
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
