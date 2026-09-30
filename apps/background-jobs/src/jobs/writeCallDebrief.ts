import { Effect, Schema } from "effect";
import { CALL_DEBRIEF_JOB_ID } from "#calls/debrief/constants";
import { writeCallDebrief } from "#calls/debrief/write";
import { createJob } from "#lib/jobs/index";

export const WriteCallDebrief = createJob({
  id: CALL_DEBRIEF_JOB_ID,
  payload: Schema.Struct({ callId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.writeCallDebrief")(function* ({ callId }) {
    yield* writeCallDebrief({ callId });
  }),
});
