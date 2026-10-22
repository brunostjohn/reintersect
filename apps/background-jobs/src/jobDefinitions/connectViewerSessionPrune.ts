import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectViewerSessionPruneDefinition = defineJob({
  id: "connect-viewer-session-prune",
  payload: Schema.Struct({}),
  concurrency: 1,
});
