import { Schema } from "effect";

export const StructuredContentSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });
