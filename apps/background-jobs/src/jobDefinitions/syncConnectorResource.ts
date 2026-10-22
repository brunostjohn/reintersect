import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { ConnectorResourceSyncReasonSchema } from "#memory/connectorScheduling";

export const SYNC_CONNECTOR_RESOURCE_JOB = "sync-connector-resource";
export const SYNC_CONNECTOR_RESOURCE_CONCURRENCY = 4;

export const SyncConnectorResourceDefinition = defineJob({
  id: SYNC_CONNECTOR_RESOURCE_JOB,
  payload: Schema.Struct({
    organizationId: Schema.String,
    externalRef: Schema.String,
    reason: ConnectorResourceSyncReasonSchema,
  }),
  concurrency: SYNC_CONNECTOR_RESOURCE_CONCURRENCY,
});
