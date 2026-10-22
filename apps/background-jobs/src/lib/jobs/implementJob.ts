import type { JobDefinition, JobHandlers, MakeJobWorkerOptions } from "./types";
import { Effect, Layer, type Schema } from "effect";
import { makeJobWorker } from "./worker";

const makeLayer = <Id extends string, Fields extends Schema.Struct.Fields, Errors, Dependencies>({
  id,
  payload,
  run,
  onFinalFailure,
  ...options
}: MakeJobWorkerOptions<Id, Fields, Errors, Dependencies>) =>
  Layer.scopedDiscard(
    makeJobWorker({ id, payload, run, onFinalFailure, ...options }).pipe(
      Effect.withSpan(`worker.${id}.acquire`),
    ),
  );

export const implementJob = <
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies,
>(
  definition: JobDefinition<Id, Fields>,
  { run, onFinalFailure }: JobHandlers<Fields, Errors, Dependencies>,
) =>
  ({
    ...definition,
    layer: makeLayer({
      id: definition.id,
      payload: definition.payload,
      run,
      onFinalFailure,
      ...definition.workerOptions,
    }),
    run,
    onFinalFailure,
  }) as const;
