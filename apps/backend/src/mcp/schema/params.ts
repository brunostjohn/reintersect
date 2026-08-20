import { Schema } from "effect";
import { ClientInfoSchema } from "#mcp/schema/clientInfo";

export const ParamsSchema = Schema.Struct({
  clientInfo: Schema.optional(ClientInfoSchema),
  protocolVersion: Schema.optional(Schema.String),
});
