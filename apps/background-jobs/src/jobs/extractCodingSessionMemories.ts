import { Effect, Schema } from "effect";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { extractCodingSessionMemoriesOnce } from "#memory/codingSession/extraction";

export const ExtractCodingSessionMemories = createJob({
  id: "extract-coding-session-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ organizationId: Schema.String, sessionId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.extractCodingSessionMemories")(function* ({ organizationId, sessionId }) {
    yield* extractCodingSessionMemoriesOnce({ organizationId, sessionId });
  }),
});
