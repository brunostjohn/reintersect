import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Effect, Schema } from "effect";
import { WorkspaceNotRequired } from "#mcp/annotations/workspaceNotRequired";
import { requireMcpPrincipal } from "#mcp/principal";

export const GetWorkspaces = Tool.make("GetWorkspaces", {
  description:
    "List the workspaces (organizations) you belong to. The workspace this connection currently operates in is marked with current: true. Pass a workspace id to SetWorkspace to switch; every other tool reads and writes within the current workspace.",
  dependencies: [PrismaService],
  success: Schema.Struct({
    workspaces: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        current: Schema.optional(Schema.Boolean),
      }),
    ),
  }),
  failure: Schema.Any,
})
  .annotate(WorkspaceNotRequired, true)
  .annotate(Tool.Title, "Get Workspaces")
  .annotate(InvocationStatus, { invoking: "Loading workspaces", invoked: "Loaded workspaces" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const GetWorkspacesLive = Effect.fn("mcp.GetWorkspacesLive")(function* (): EffectToolFn<
  typeof GetWorkspaces
> {
  const db = yield* PrismaService;
  const principal = yield* requireMcpPrincipal;

  const members = yield* db.member.findMany({
    where: { userId: principal.userId, deactivated: false },
    select: {
      organizationId: true,
      organization: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return {
    workspaces: members.map(({ organizationId, organization }) => ({
      id: organizationId,
      name: organization.name,
      ...(principal.workspace?.orgId === organizationId ? { current: true } : {}),
    })),
  };
});
