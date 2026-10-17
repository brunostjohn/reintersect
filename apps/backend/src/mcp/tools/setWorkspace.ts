import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { WorkspaceNotRequired } from "#mcp/annotations/workspaceNotRequired";
import { requireMcpPrincipal } from "#mcp/principal";
import { McpWorkspace } from "#mcp/services/workspace";

export const SetWorkspace = Tool.make("SetWorkspace", {
  parameters: {
    workspaceId: Schema.String.pipe(
      Schema.pattern(/^[a-z][a-z0-9]{15,40}$/),
      Schema.annotations({
        description:
          "ID of the workspace to point this connection at, as returned by GetWorkspaces.",
      }),
    ),
  },
  description:
    "Switch this connection's current workspace. You must be an active member of the target workspace. All other tools operate within the current workspace, so call this before reading from a different workspace. Returns the new current workspace.",
  dependencies: [PrismaService, McpWorkspace],
  success: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
  }),
  failure: Schema.Any,
})
  .annotate(WorkspaceNotRequired, true)
  .annotate(Tool.Title, "Set Workspace")
  .annotate(InvocationStatus, { invoking: "Switching workspace", invoked: "Switched workspace" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const SetWorkspaceLive = Effect.fn("mcp.SetWorkspaceLive")(function* ({
  workspaceId,
}: Tool.Parameters<typeof SetWorkspace>): EffectToolFn<typeof SetWorkspace> {
  const workspace = yield* McpWorkspace;

  const principal = yield* requireMcpPrincipal;
  const binding = yield* workspace.set({
    userId: principal.userId,
    clientId: principal.clientId,
    organizationId: workspaceId,
  });

  return {
    id: binding.orgId,
    name: binding.orgName,
  };
});
