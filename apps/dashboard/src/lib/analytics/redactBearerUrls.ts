import type { BeforeSendFn, Properties } from "posthog-js";
import { Record } from "effect";
import { redactBearerValues } from "$lib/analytics/bearerUrls";

const SNAPSHOT_DATA_PROPERTY = "$snapshot_data";

const redactProperties = (properties: Properties) =>
  Record.map(properties, (value, key) =>
    key === SNAPSHOT_DATA_PROPERTY ? value : redactBearerValues(value),
  );

const redactOptionalProperties = (properties: Properties | undefined) =>
  properties === undefined ? undefined : redactProperties(properties);

export const redactBearerSecrets: BeforeSendFn = (result) => {
  if (result === null) return null;

  return {
    ...result,
    properties: redactProperties(result.properties),
    $set: redactOptionalProperties(result.$set),
    $set_once: redactOptionalProperties(result.$set_once),
  };
};
