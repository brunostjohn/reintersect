import { ReintersectAppRuntimeTailEntrySchema } from "@reintersect/api/apps/runtime";
import { Schema } from "effect";

export const AppRuntimeLogEntrySchema = Schema.extend(
  ReintersectAppRuntimeTailEntrySchema,
  Schema.Struct({ receivedAt: Schema.Number }),
);
export type AppRuntimeLogEntry = typeof AppRuntimeLogEntrySchema.Type;
