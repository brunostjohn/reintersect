import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  CONNECTOR_IMPORT_JOB_OPTIONS,
  connectorImportKey,
} from "@reintersect/background-jobs/memory";
import { Effect } from "effect";

export const scheduleConnectorImport = Effect.fn("connectorImport.schedule")(function* (
  importId: string,
) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("backfill-connector-memories", {
    payload: { importId },
    ...CONNECTOR_IMPORT_JOB_OPTIONS,
    idempotencyKey: connectorImportKey({ cursorKey: "start", importId }),
  }).pipe(
    Effect.catchAll((error) =>
      Effect.logError("Failed to schedule the connector history import", {
        cause: error,
        importId,
      }),
    ),
  );
});
