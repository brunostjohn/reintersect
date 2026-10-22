import { publishCurrentPublicRecapStatus } from "@reintersect/effect/calls";
import { Effect } from "effect";
import { refreshPublicRecaps } from "#calls/publicRecapRevalidation";
import { RevalidatePublicRecapsDefinition } from "#jobDefinitions/revalidatePublicRecaps";
import { implementJob } from "#lib/jobs/index";

export const RevalidatePublicRecaps = implementJob(RevalidatePublicRecapsDefinition, {
  run: Effect.fn("RevalidatePublicRecapsJob.run")(function* ({ callIds }) {
    yield* refreshPublicRecaps(callIds).pipe(
      Effect.ensuring(Effect.forEach(callIds, publishCurrentPublicRecapStatus, { discard: true })),
    );
  }),
});
