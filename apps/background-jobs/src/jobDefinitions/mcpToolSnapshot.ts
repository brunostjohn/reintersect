import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const McpToolSnapshotDefinition = defineJob({
  id: "mcp-tool-snapshot",
  payload: Schema.Struct({ connectorId: Schema.String, memberId: Schema.optional(Schema.String) }),
});
export const McpToolSnapshotSweepDefinition = defineJob({
  id: "mcp-tool-snapshot-sweep",
  payload: Schema.Struct({}),
});
