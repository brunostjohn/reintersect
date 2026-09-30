import { publishCurrentPublicRecapStatus } from "@reintersect/effect/calls";
import { Effect, Schema } from "effect";
import { refreshPublicRecaps } from "#calls/publicRecapRevalidation";
import { createJob } from "#lib/jobs/index";

export const RevalidatePublicRecaps = createJob({
  id: "revalidate-public-recaps",
  payload: Schema.Struct({ callIds: Schema.NonEmptyArray(Schema.String) }),
  run: Effect.fn("RevalidatePublicRecapsJob.run")(function* ({ callIds }) {
    yield* refreshPublicRecaps(callIds).pipe(
      Effect.ensuring(Effect.forEach(callIds, publishCurrentPublicRecapStatus, { discard: true })),
    );
  }),
});
