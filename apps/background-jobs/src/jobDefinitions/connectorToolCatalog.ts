import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncConnectorToolCatalogDefinition = defineJob({
  id: "sync-connector-tool-catalog",
  payload: Schema.Struct({ onlyWhenEmpty: Schema.Boolean }),
});
export const SyncMcpConnectorToolsDefinition = defineJob({
  id: "sync-mcp-connector-tools",
  payload: Schema.Struct({ connectorId: Schema.String }),
});
