import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { Array, Effect, Option, Schema } from "effect";
import { AgentComposioSession } from "#ai/agentSession";
import { withSafeToolFailure } from "#ai/tools/lib";

export const CheckConnections = Tool.make("CheckConnections", {
  description:
    "Check which third-party apps you can actually use for this user, with the live status of each. Call this before using any app tool. An app is usable when isActive is true, or when isNoAuth is true (those need no sign-in at all). Anything else — absent from the results, or present with isActive false — means you cannot use it yet, so call createConnection to ask the user to sign in; never paste a sign-in link into your reply. Pass toolkitSlugs to check specific apps, or omit it to list the apps that are already connected.",
  parameters: {
    toolkitSlugs: Schema.Array(Schema.String).pipe(
      Schema.annotations({
        description:
          'Optional toolkit slugs to restrict the results to, for example ["gmail", "linear"]. Omit to list every app that is already connected.',
      }),
      Schema.optional,
    ),
  },
  dependencies: [AgentComposioSession],
  success: Schema.Array(
    Schema.Struct({
      toolkitSlug: Schema.String,
      toolkitName: Schema.String,
      isActive: Schema.Boolean,
      isNoAuth: Schema.Boolean,
      status: Schema.optional(Schema.String),
    }),
  ),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Check Connections")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const CheckConnectionsLive = Effect.fn("ai.CheckConnectionsLive")(function* ({
  toolkitSlugs,
}: Tool.Parameters<typeof CheckConnections>): EffectToolFn<typeof CheckConnections> {
  const session = yield* AgentComposioSession;

  const requested = Option.filter(
    Option.fromNullable(toolkitSlugs),
    (slugs) => slugs.length > 0,
  ).pipe(Option.map(Array.map((slug) => slug.toLowerCase())));

  const { items } = yield* withSafeToolFailure(
    session.toolkits(
      Option.match(requested, {
        onNone: () => ({ isConnected: true }),
        onSome: (toolkits) => ({ toolkits: [...toolkits] }),
      }),
    ),
  );

  return Array.map(items, (item) => ({
    toolkitSlug: item.slug,
    toolkitName: item.name,
    isActive: item.connection?.isActive === true,
    isNoAuth: item.isNoAuth,
    status: item.connection?.connectedAccount?.status,
  }));
});
