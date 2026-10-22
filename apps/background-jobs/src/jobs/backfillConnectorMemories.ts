import { FetchHttpClient } from "@effect/platform";
import { Effect } from "effect";
import { BackfillConnectorMemoriesDefinition } from "#jobDefinitions/backfillConnectorMemories";
import { implementJob } from "#lib/jobs/index";
import { failConnectorImport, runConnectorBackfill } from "#memory/connectorBackfill";

export const BackfillConnectorMemories = implementJob(BackfillConnectorMemoriesDefinition, {
  run: Effect.fn("jobs.backfillConnectorMemories")(function* ({ importId }) {
    yield* Effect.annotateCurrentSpan({ importId });

    yield* runConnectorBackfill(importId).pipe(Effect.provide(FetchHttpClient.layer));
  }),
  onFinalFailure: ({ importId }) => failConnectorImport(importId),
});
