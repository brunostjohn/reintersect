import {
  reconcileMcpConnectorTools,
  syncComposioToolCatalog,
  syncMcpConnectorTools,
} from "@reintersect/effect/services";
import { Array, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const SyncConnectorToolCatalog = createJob({
  id: "sync-connector-tool-catalog",
  payload: Schema.Struct({ onlyWhenEmpty: Schema.Boolean }),
  run: Effect.fn("SyncConnectorToolCatalogJob.run")(function* ({ onlyWhenEmpty }) {
    const composio = yield* syncComposioToolCatalog({ onlyWhenEmpty });

    if (composio.skipped) return;

    const mcp = yield* reconcileMcpConnectorTools;

    yield* Effect.logInfo("Synced the connector tool catalog", {
      toolkits: composio.toolkits.length,
      guarded: Array.filter(composio.toolkits, ({ status }) => status === "guarded").length,
      fetchFailed: Array.filter(composio.toolkits, ({ status }) => status === "fetch-failed")
        .length,
      removedToolkits: Array.filter(composio.missing, ({ removed }) => removed).length,
      mcpConnectors: mcp.length,
    });
  }),
});

export const SyncMcpConnectorTools = createJob({
  id: "sync-mcp-connector-tools",
  payload: Schema.Struct({ connectorId: Schema.String }),
  run: Effect.fn("SyncMcpConnectorToolsJob.run")(function* ({ connectorId }) {
    yield* syncMcpConnectorTools(connectorId);
  }),
});
