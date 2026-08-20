import { Context } from "effect";
import { constFalse } from "effect/Function";

export class WorkspaceNotRequired extends Context.Reference<WorkspaceNotRequired>()(
  "@reintersect/backend/mcp/WorkspaceNotRequired",
  {
    defaultValue: constFalse,
  },
) {}
