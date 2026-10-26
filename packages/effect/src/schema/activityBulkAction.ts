import { Schema } from "effect";

export const ActivityBulkActionKindSchema = Schema.Literal("markAllRead", "deleteAllRead");

export type ActivityBulkActionKind = typeof ActivityBulkActionKindSchema.Type;
