import type { EffectToolFn } from "@reintersect/effect/ai";
import type { ComposioConnections, ComposioToolkitConnection } from "@reintersect/effect/services";
import { Tool } from "@effect/ai";
import { KeyValueStore } from "@effect/platform";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  internalToolkitSlug,
  publicToolkitSlug,
  WEB_SEARCH_TOOLKIT_SLUG,
} from "@reintersect/effect/schema";
import {
  Composio,
  ConnectorCatalogComposio,
  CurrentUser,
  facetCounts,
  MeilisearchService,
  RedisClientService,
  readComposioConnections,
  readToolkitMetadata,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Order, Record, Schema } from "effect";
import { ToolkitAuthTypeSchema } from "#ai/schema";
import { withSafeToolFailure } from "#ai/tools/lib";

export const CheckConnections = Tool.make("CheckConnections", {
  description:
    'Check which third-party apps you can use for this member right now, with the live status of each. An app is usable when isActive is true, or when isNoAuth is true, which means it needs no sign-in. Anything else, missing from the results or listed with isActive false, is not usable yet: call createConnection to ask the member to connect it, and never paste a sign-in link into your reply. authType says which connection an app uses: "user" is the member\'s personal one, "workspace" is the workspace-wide one, and "both" means every ExecuteConnectorTools item for that app needs auth set to "user" or "workspace". Pass toolkitSlugs to check specific apps, or leave it out to list the apps that are already connected.',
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
          'Optional app slugs to restrict the results to, for example ["gmail", "linear"]. Omit to list every app that is already connected.',
      }),
      Schema.optional,
    ),
  },
  dependencies: [
    CurrentUser,
    Composio,
    ConnectorCatalogComposio,
    KeyValueStore.KeyValueStore,
    MeilisearchService,
    RedisClientService,
  ],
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

type ToolkitStatus = Tool.Success<typeof CheckConnections>[number];

const ACTIVE_STATUS = "ACTIVE";

const WEB_SEARCH_NAME = "Web search";

const WEB_SEARCH_TOOLKIT = internalToolkitSlug(WEB_SEARCH_TOOLKIT_SLUG);

const CATALOG_FILTER = 'source = "composio" AND deprecated = false';

const NO_AUTH_FILTER = `${CATALOG_FILTER} AND noAuth = true`;

const catalogToolkits = (filter: string, unreachable: ReadonlyArray<string>) =>
  facetCounts({ facet: "toolkit", filter }).pipe(
    Effect.map((counts) => HashSet.fromIterable(Record.keys(counts))),
    Effect.catchTag("MeilisearchError", (error) =>
      Effect.logWarning("Could not read apps from the connected-tools catalog", {
        cause: error.cause._tag,
      }).pipe(Effect.as(HashSet.fromIterable(unreachable))),
    ),
  );

const toolkitName = (toolkit: string) =>
  Effect.if(publicToolkitSlug(toolkit) === WEB_SEARCH_TOOLKIT_SLUG, {
    onTrue: () => Effect.succeedSome(WEB_SEARCH_NAME),
    onFalse: () =>
      readToolkitMetadata(toolkit).pipe(
        Effect.map(({ name }) => Option.some(name)),
        Effect.catchTag("ComposioError", () => Effect.succeedNone),
      ),
  });

interface ToolkitStatusOptions {
  readonly toolkit: string;
  readonly connection: Option.Option<ComposioToolkitConnection>;
  readonly noAuth: boolean;
  readonly catalogued: boolean;
}

const toolkitStatus = ({ toolkit, connection, noAuth, catalogued }: ToolkitStatusOptions) =>
  toolkitName(toolkit).pipe(
    Effect.map((name) =>
      Option.liftPredicate(
        {
          toolkitSlug: publicToolkitSlug(toolkit),
          toolkitName: Option.getOrElse(name, () => toolkit),
          isActive: Option.isSome(connection),
          isNoAuth: noAuth,
          status: Option.getOrUndefined(Option.as(connection, ACTIVE_STATUS)),
          authType: Option.getOrUndefined(Option.map(connection, ({ authType }) => authType)),
        } satisfies ToolkitStatus,
        () => Option.isSome(name) || Option.isSome(connection) || noAuth || catalogued,
      ),
    ),
  );

interface CheckedToolkitsOptions {
  readonly requested: Option.Option<ReadonlyArray<string>>;
  readonly connections: ComposioConnections;
}

const checkedToolkits = ({ requested, connections }: CheckedToolkitsOptions) =>
  Option.match(requested, {
    onNone: () => Array.sort([...connections.keys()], Order.string),
    onSome: Array.dedupe,
  });

export const CheckConnectionsLive = Effect.fn("ai.CheckConnectionsLive")(function* ({
  toolkitSlugs,
}: Tool.Parameters<typeof CheckConnections>): EffectToolFn<typeof CheckConnections> {
  const user = yield* CurrentUser;

  const requested = Option.filter(
    Option.fromNullable(toolkitSlugs),
    (slugs) => slugs.length > 0,
  ).pipe(Option.map(Array.map((slug) => internalToolkitSlug(slug.trim()).toLowerCase())));

  const [connections, noAuthToolkits, knownToolkits] = yield* withSafeToolFailure(
    Effect.all(
      [
        readComposioConnections({ memberId: user.memberId, orgId: user.orgId }),
        catalogToolkits(NO_AUTH_FILTER, [WEB_SEARCH_TOOLKIT]),
        catalogToolkits(CATALOG_FILTER, []),
      ],
      { concurrency: 3 },
    ),
  );

  const statuses = yield* Effect.forEach(
    checkedToolkits({ requested, connections }),
    (toolkit) =>
      toolkitStatus({
        toolkit,
        connection: Option.fromNullable(connections.get(toolkit)),
        noAuth: HashSet.has(noAuthToolkits, toolkit),
        catalogued: HashSet.has(knownToolkits, toolkit),
      }),
    { concurrency: 8 },
  );

  yield* Effect.annotateCurrentSpan({
    "connected_tools.requested": Option.getOrElse(requested, () => []),
    "connected_tools.connected": connections.size,
  });

  return Array.getSomes(statuses);
});
