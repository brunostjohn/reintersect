import { defineJob } from "#lib/jobs/defineJob";
import { ConnectorResourceSignalsPayloadSchema } from "#memory/connectorScheduling";

export const APPLY_CONNECTOR_RESOURCE_SIGNALS_JOB = "apply-connector-resource-signals";
export const APPLY_CONNECTOR_RESOURCE_SIGNALS_CONCURRENCY = 4;

export const ApplyConnectorResourceSignalsDefinition = defineJob({
  id: APPLY_CONNECTOR_RESOURCE_SIGNALS_JOB,
  payload: ConnectorResourceSignalsPayloadSchema,
  concurrency: APPLY_CONNECTOR_RESOURCE_SIGNALS_CONCURRENCY,
});
