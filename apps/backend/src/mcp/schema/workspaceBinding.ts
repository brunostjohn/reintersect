import { Schema } from "effect";

export const McpWorkspaceBindingSchema = Schema.Struct({
  userId: Schema.String,
  memberId: Schema.String,
  orgId: Schema.String,
});
