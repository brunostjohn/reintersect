import type {
  BackfillOutcome,
  BackfillPage,
  DiscoverBackfillOptions,
  ProcessBackfillOptions,
} from "./types";
import { Effect, JSONSchema, Schema } from "effect";
import { JsonObjectSchema } from "./types";

interface DefinitionOptions<Fields extends Schema.Struct.Fields, DE, DR, PE, PR> {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly completion: string;
  readonly version: number;
  readonly maxConcurrency: number;
  readonly parameters: Schema.Struct<Fields>;
  readonly discover: (
    options: Omit<DiscoverBackfillOptions, "parameters"> & {
      readonly parameters: Schema.Schema.Type<Schema.Struct<Fields>>;
    },
  ) => Effect.Effect<BackfillPage, DE, DR>;
  readonly process: (
    options: Omit<ProcessBackfillOptions, "parameters"> & {
      readonly parameters: Schema.Schema.Type<Schema.Struct<Fields>>;
    },
  ) => Effect.Effect<BackfillOutcome, PE, PR>;
}

export const defineBackfill = <Fields extends Schema.Struct.Fields, DE, DR, PE, PR>(
  options: DefinitionOptions<Fields, DE, DR, PE, PR>,
) => ({
  id: options.id,
  version: options.version,
  maxConcurrency: options.maxConcurrency,
  decodeParameters: (input: unknown) =>
    Schema.decodeUnknown(options.parameters, { onExcessProperty: "error" })(input).pipe(
      Effect.flatMap(Schema.decodeUnknown(JsonObjectSchema)),
    ),
  metadata: {
    id: options.id,
    version: options.version,
    title: options.title,
    description: options.description,
    completion: options.completion,
    parameterSchema: JSONSchema.make(options.parameters),
    limits: {
      concurrency: { min: 1, max: options.maxConcurrency, default: options.maxConcurrency },
      itemsPerMinute: { min: 1, max: 600, default: 60 },
    },
  },
  discover: (request: DiscoverBackfillOptions) =>
    Schema.decodeUnknown(options.parameters, { onExcessProperty: "error" })(
      request.parameters,
    ).pipe(Effect.flatMap((parameters) => options.discover({ ...request, parameters }))),
  process: (request: ProcessBackfillOptions) =>
    Schema.decodeUnknown(options.parameters, { onExcessProperty: "error" })(
      request.parameters,
    ).pipe(Effect.flatMap((parameters) => options.process({ ...request, parameters }))),
});
