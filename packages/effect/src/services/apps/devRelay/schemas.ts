import { Schema } from "effect";

const HttpHeadersSchema = Schema.Record({ key: Schema.String, value: Schema.String });

const AppDevRelayRegistryEntrySchema = Schema.Struct({
  replicaId: Schema.String,
  connectionId: Schema.String,
});
export type AppDevRelayRegistryEntry = typeof AppDevRelayRegistryEntrySchema.Type;

export const AppDevRelayRegistryEntryJsonSchema = Schema.parseJson(AppDevRelayRegistryEntrySchema);

const AppDevRelayOutcomeSchema = Schema.Union(
  Schema.TaggedStruct("Response", { status: Schema.Int, body: Schema.String }),
  Schema.TaggedStruct("Offline", {}),
);
export type AppDevRelayOutcome = typeof AppDevRelayOutcomeSchema.Type;

const AppDevRelayBusRequestSchema = Schema.TaggedStruct("Request", {
  correlationId: Schema.String,
  replyTo: Schema.String,
  installId: Schema.String,
  connectionId: Schema.String,
  deliveryId: Schema.String,
  headers: HttpHeadersSchema,
  body: Schema.String,
  timeoutMillis: Schema.Number,
});
export type AppDevRelayBusRequest = typeof AppDevRelayBusRequestSchema.Type;

const AppDevRelayBusMessageSchema = Schema.Union(
  AppDevRelayBusRequestSchema,
  Schema.TaggedStruct("Reply", { correlationId: Schema.String, outcome: AppDevRelayOutcomeSchema }),
  Schema.TaggedStruct("Evict", { installId: Schema.String, connectionId: Schema.String }),
);
export type AppDevRelayBusMessage = typeof AppDevRelayBusMessageSchema.Type;

export const AppDevRelayBusMessageJsonSchema = Schema.parseJson(AppDevRelayBusMessageSchema);
