import type { Effect, Option, Schema } from "effect";
import type { Notifications } from "@/exports/services/notifications";
import type { LayersProvidedByMainLive } from "@/layers";

export interface MakeOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  Errors,
  Dependencies extends LayersProvidedByMainLive | Notifications,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  run: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    mutationId: Option.Option<string>,
  ) => Effect.Effect<void, Errors, Dependencies>;
}

export interface WorkerData<Fields extends Schema.Struct.Fields> {
  payload: Schema.Schema.Type<Schema.Struct<Fields>>;
  id: string;
  timestamp: number;
  sentryTrace: string;
  sentryBaggage: string;
  jobId: string;
  mutationId?: string;
}
