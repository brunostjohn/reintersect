import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordAppMemoryPayload = Schema.Struct({
  installId: Schema.String,
  nonce: Schema.String,
  text: Schema.String,
  circleId: Schema.optional(Schema.String),
  aboutMemberId: Schema.optional(Schema.String),
  source: Schema.optional(Schema.Struct({ url: Schema.String, title: Schema.String })),
  requestedAt: Schema.DateFromNumber,
});

export const RecordAppMemoryDefinition = defineJob({
  id: "record-app-memory",
  payload: RecordAppMemoryPayload,
  concurrency: 4,
});
