import { Schema } from "effect";

export const ToolkitAuthTypeSchema = Schema.Literal("user", "workspace", "both");
export type ToolkitAuthType = Schema.Schema.Type<typeof ToolkitAuthTypeSchema>;

export const MultiExecuteAuthSchema = Schema.Literal("user", "workspace");
export type MultiExecuteAuth = Schema.Schema.Type<typeof MultiExecuteAuthSchema>;
