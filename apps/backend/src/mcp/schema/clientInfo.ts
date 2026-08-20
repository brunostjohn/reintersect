import { Schema } from "effect";

export const ClientInfoSchema = Schema.Struct({
  name: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  protocolVersion: Schema.optional(Schema.String),
});
