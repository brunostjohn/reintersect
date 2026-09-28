import { Option, Schema } from "effect";

const DetectedIntegrationsSchema = Schema.Array(
  Schema.Struct({
    slug: Schema.String,
    name: Schema.String,
    source: Schema.Literal("bot", "log"),
  }),
);

export type SlackDetectedIntegration = (typeof DetectedIntegrationsSchema.Type)[number];

const decode = Schema.decodeUnknownOption(DetectedIntegrationsSchema);

export const detectedIntegrations = (value: unknown) =>
  Option.getOrElse(decode(value), (): ReadonlyArray<SlackDetectedIntegration> => []);
