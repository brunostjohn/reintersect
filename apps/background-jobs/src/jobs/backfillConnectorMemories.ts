import { FetchHttpClient } from "@effect/platform";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { failConnectorImport, runConnectorBackfill } from "#memory/connectorBackfill";

export const BackfillConnectorMemories = createJob({
  id: "backfill-connector-memories",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.backfillConnectorMemories")(function* ({ importId }) {
    yield* Effect.annotateCurrentSpan({ importId });

    yield* runConnectorBackfill(importId).pipe(Effect.provide(FetchHttpClient.layer));
  }),
  onFinalFailure: ({ importId }) => failConnectorImport(importId),
});
