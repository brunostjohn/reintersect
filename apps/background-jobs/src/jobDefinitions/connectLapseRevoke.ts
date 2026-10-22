import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectLapseRevokeDefinition = defineJob({
  id: "connect-lapse-revoke",
  payload: Schema.Struct({}),
  concurrency: 1,
});
