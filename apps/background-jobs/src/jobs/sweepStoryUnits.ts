import { Effect } from "effect";
import { SweepStoryUnitsDefinition } from "#jobDefinitions/sweepStoryUnits";
import { implementJob } from "#lib/jobs/index";
import { storiesJobsEnabled } from "#stories/config";
import { sweepQuietStories } from "#stories/quiet/sweep";
import { fanOutStorySweep } from "#stories/sweep/fanOut";
import { sweepOrganizationUnits } from "#stories/sweep/run";

export const SweepStoryUnits = implementJob(SweepStoryUnitsDefinition, {
  run: Effect.fn("SweepStoryUnitsJob.run")(function* ({ organizationId }) {
    const enabled = yield* storiesJobsEnabled;

    if (!enabled) return yield* Effect.logInfo("Stories jobs are off; skipped the unit sweep");

    if (organizationId === undefined) {
      yield* fanOutStorySweep;

      return yield* sweepQuietStories;
    }

    yield* sweepOrganizationUnits(organizationId);
  }),
});
