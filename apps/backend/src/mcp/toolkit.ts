import { Toolkit } from "@effect/ai";
import {
  MemoryToolkit,
  MemoryToolkitLive,
  ReintersectToolkit,
  ReintersectToolkitLive,
} from "@reintersect/background-jobs/ai/tools";
import { Effect } from "effect";
import {
  GetWorkspacesLive,
  IngestCodingSessionLive,
  McpToolkit,
  RecallForCodingSessionLive,
  SetWorkspaceLive,
} from "#mcp/tools/index";

export const FullToolkit = Toolkit.merge(ReintersectToolkit, MemoryToolkit, McpToolkit);

export const FullToolkitLive = FullToolkit.toLayer(
  Effect.succeed({
    ...ReintersectToolkitLive,
    ...MemoryToolkitLive,
    GetWorkspaces: GetWorkspacesLive,
    SetWorkspace: SetWorkspaceLive,
    RecallForCodingSession: RecallForCodingSessionLive,
    IngestCodingSession: IngestCodingSessionLive,
  }),
);
