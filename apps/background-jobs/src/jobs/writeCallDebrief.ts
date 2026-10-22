import { Effect } from "effect";
import { writeCallDebrief } from "#calls/debrief/write";
import { WriteCallDebriefDefinition } from "#jobDefinitions/writeCallDebrief";
import { implementJob } from "#lib/jobs/index";

export const WriteCallDebrief = implementJob(WriteCallDebriefDefinition, {
  run: Effect.fn("jobs.writeCallDebrief")(function* ({ callId }) {
    yield* writeCallDebrief({ callId });
  }),
});
