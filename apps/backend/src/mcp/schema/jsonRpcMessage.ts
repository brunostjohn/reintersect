import { Schema } from "effect";
import { ParamsSchema } from "#mcp/schema/params";

export const JsonRpcMessageSchema = Schema.Struct({
  id: Schema.optional(Schema.NullOr(Schema.Union(Schema.String, Schema.Number))),
  method: Schema.optional(Schema.String),
  params: Schema.optional(ParamsSchema),
});

export const isJsonRpcMessage = JsonRpcMessageSchema.pipe(Schema.is);
