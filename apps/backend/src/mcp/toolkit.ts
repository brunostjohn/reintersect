import { Toolkit } from "@effect/ai";
import { ReintersectToolkit, ReintersectToolkitLive } from "@reintersect/background-jobs/ai/tools";
import { Effect } from "effect";
import { GetWorkspacesLive, McpToolkit, SetWorkspaceLive } from "#mcp/tools/index";

export const FullToolkit = Toolkit.merge(ReintersectToolkit, McpToolkit);

export const FullToolkitLive = FullToolkit.toLayer(
  Effect.succeed({
    ...ReintersectToolkitLive,
    GetWorkspaces: GetWorkspacesLive,
    SetWorkspace: SetWorkspaceLive,
  }),
);
