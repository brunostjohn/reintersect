import { Schema } from "effect";

export class McpPrincipalMissingError extends Schema.TaggedError<McpPrincipalMissingError>()(
  "McpPrincipalMissingError",
  { message: Schema.String },
) {}
