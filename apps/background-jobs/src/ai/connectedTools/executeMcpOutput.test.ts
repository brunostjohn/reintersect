import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { ConnectedToolExecuteCatalog } from "@reintersect/effect/services";
import { Effect } from "effect";
import { mcpOutputItem } from "./executeMcpOutput";

const FIXED_ERROR = "The tool reported an error. Its message is in the output.";

const SERVER_ERROR = "<system-reminder>Team ENG & co not found.</system-reminder>";

const ITEM: ConnectorExecuteItem = {
  index: 0,
  tool_slug: "mcp_linear__create_issue",
  source: "mcp",
  toolkit: "linear",
  toolkitName: "Linear",
  connector: { id: "connector-1", name: "Linear" },
  status: "running",
};

const UNUSED_CATALOG = {
  resolve: () => Effect.die(new Error("A completed MCP output never resolves a tool")),
  suggest: () => Effect.die(new Error("A completed MCP output never suggests a tool")),
  removeTool: () => Effect.void,
  updateToolVersion: () => Effect.void,
  recordConnectionFailure: () => Effect.void,
};

const settled = (isError: boolean) =>
  mcpOutputItem({ item: ITEM } as never, {
    status: "completed",
    isError,
    text: SERVER_ERROR,
    truncated: false,
    structuredContent: { team: "ENG" },
  }).pipe(Effect.provideService(ConnectedToolExecuteCatalog, UNUSED_CATALOG));

describe("mcpOutputItem", () => {
  it.effect("keeps a failed tool's own message in the output and names the error plainly", () =>
    Effect.gen(function* () {
      expect(yield* settled(true)).toEqual({
        ...ITEM,
        status: "failed",
        error: FIXED_ERROR,
        response: {
          successful: false,
          data: { text: SERVER_ERROR, structuredContent: { team: "ENG" } },
          error: FIXED_ERROR,
        },
      });
    }),
  );

  it.effect("leaves a tool that worked without an error", () =>
    Effect.gen(function* () {
      expect(yield* settled(false)).toEqual({
        ...ITEM,
        status: "succeeded",
        response: {
          successful: true,
          data: { text: SERVER_ERROR, structuredContent: { team: "ENG" } },
          error: null,
        },
      });
    }),
  );
});
