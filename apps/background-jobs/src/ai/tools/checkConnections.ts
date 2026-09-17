import type { ToolkitConnectionState } from "@composio/core";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  internalToolkitSlug,
  isWebSearchToolkit,
  publicToolkitSlug,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { AgentComposioSessions } from "#ai/agentSession";
import { authTypeOf, isConnectedWithAuth } from "#ai/dualComposio/routing";
import { ToolkitAuthTypeSchema } from "#ai/schema";
import { withSafeToolFailure } from "#ai/tools/lib";

export const CheckConnections = Tool.make("CheckConnections", {
  description:
    'Check which third-party apps you can actually use for this user, with the live status of each. Call this before using any app tool. An app is usable when isActive is true, or when isNoAuth is true (those need no sign-in at all). Anything else, absent from the results or present with isActive false, means you cannot use it yet, so call createConnection to ask the user to sign in; never paste a sign-in link into your reply. authType tells you which credential an app uses: "user" is a personal connection, "workspace" is a workspace-wide connection (pass auth: "workspace" when executing its tools), and "both" means you MUST pass auth: "user" or auth: "workspace" on every executed tool for that app. Pass toolkitSlugs to check specific apps, or omit it to list the apps that are already connected.',
  parameters: {
    toolkitSlugs: Schema.Array(
      Schema.String.pipe(
        Schema.annotations({
          description:
            'Slug of one app to check, lowercase, for example "gmail". The toolkitSlug field of an earlier CheckConnections result is always a valid value.',
        }),
      ),
    ).pipe(
      Schema.annotations({
        description:
          'Optional toolkit slugs to restrict the results to, for example ["gmail", "linear"]. Omit to list every app that is already connected.',
      }),
      Schema.optional,
    ),
  },
  dependencies: [AgentComposioSessions],
  success: Schema.Array(
    Schema.Struct({
      toolkitSlug: Schema.String,
      toolkitName: Schema.String,
      isActive: Schema.Boolean,
      isNoAuth: Schema.Boolean,
      status: Schema.optional(Schema.String),
      authType: Schema.optional(ToolkitAuthTypeSchema),
    }),
  ),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Check Connections")
  .annotate(InvocationStatus, { invoking: "Checking connections", invoked: "Checked connections" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

type MergedToolkitStatus = Tool.Success<typeof CheckConnections>[number];

const presentToolkitStatus = (item: ToolkitConnectionState) => ({
  toolkitSlug: publicToolkitSlug(item.slug),
  toolkitName: isWebSearchToolkit(item) ? "Web search" : item.name,
});

const mergeToolkitStatuses = (
  personal: ReadonlyArray<ToolkitConnectionState>,
  workspace: ReadonlyArray<ToolkitConnectionState>,
): ReadonlyArray<MergedToolkitStatus> => {
  const workspaceBySlug = new Map(workspace.map((item) => [item.slug.toLowerCase(), item]));
  const personalSlugs = new Set(personal.map((item) => item.slug.toLowerCase()));

  const fromPersonal = Array.map(personal, (item): MergedToolkitStatus => {
    const counterpart = workspaceBySlug.get(item.slug.toLowerCase());
    const personallyActive = isConnectedWithAuth(item);
    const workspaceActive = counterpart !== undefined && isConnectedWithAuth(counterpart);

    return {
      ...presentToolkitStatus(item),
      isActive: item.connection?.isActive === true || workspaceActive,
      isNoAuth: item.isNoAuth,
      status: item.connection?.connectedAccount?.status,
      authType: Option.getOrUndefined(authTypeOf(personallyActive, workspaceActive)),
    };
  });

  const workspaceOnly = Array.filterMap(workspace, (item) => {
    if (personalSlugs.has(item.slug.toLowerCase())) return Option.none();

    return Option.some({
      ...presentToolkitStatus(item),
      isActive: isConnectedWithAuth(item),
      isNoAuth: item.isNoAuth,
      status: item.connection?.connectedAccount?.status,
      authType: Option.getOrUndefined(authTypeOf(false, isConnectedWithAuth(item))),
    } satisfies MergedToolkitStatus);
  });

  return Array.appendAll(fromPersonal, workspaceOnly);
};

export const CheckConnectionsLive = Effect.fn("ai.CheckConnectionsLive")(function* ({
  toolkitSlugs,
}: Tool.Parameters<typeof CheckConnections>): EffectToolFn<typeof CheckConnections> {
  const sessions = yield* AgentComposioSessions;

  const requested = Option.filter(
    Option.fromNullable(toolkitSlugs),
    (slugs) => slugs.length > 0,
  ).pipe(Option.map(Array.map((slug) => internalToolkitSlug(slug.toLowerCase()))));

  const options = Option.match(requested, {
    onNone: () => ({ isConnected: true }),
    onSome: (toolkits) => ({ toolkits: [...toolkits] }),
  });

  const [personal, workspace] = yield* withSafeToolFailure(
    Effect.all([sessions.personal.toolkits(options), sessions.workspace.toolkits(options)], {
      concurrency: 2,
    }),
  );

  return mergeToolkitStatuses(personal.items, workspace.items);
});
