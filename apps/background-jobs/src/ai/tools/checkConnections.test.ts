import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  ComposioError,
  ComposioToolkitsCause,
  MeilisearchError,
  MeilisearchSearchCause,
} from "@reintersect/effect/errors";
import {
  Composio,
  ConnectorCatalogComposio,
  ConnectorCatalogFetchError,
  CurrentUser,
  MeilisearchService,
  RedisClientService,
} from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { CheckConnectionsLive } from "./checkConnections";

const MEMBER_ID = "member_1";

const ORG_ID = "org_1";

const WORKSPACE_USER_ID = `workspace-${ORG_ID}`;

const TOOLKIT_NAMES: Readonly<Record<string, string>> = {
  linear: "Linear",
  notion: "Notion",
  posthog: "PostHog",
  weather: "Weather",
};

interface HarnessOptions {
  readonly personal?: ReadonlyArray<string>;
  readonly workspace?: ReadonlyArray<string>;
  readonly noAuthToolkits?: ReadonlyArray<string>;
  readonly catalogToolkits?: ReadonlyArray<string>;
  readonly catalogDown?: boolean;
  readonly connectionsDown?: boolean;
}

const accountsOf = (userId: string, toolkits: ReadonlyArray<string>) =>
  toolkits.map((toolkit, index) => ({
    id: `ca_${userId}_${index}`,
    user_id: userId,
    status: "ACTIVE",
    is_disabled: false,
    toolkit: { slug: toolkit },
  }));

const searchFailure = new MeilisearchError({
  cause: new MeilisearchSearchCause({
    originalError: Option.none(),
    message: "Failed to search Meilisearch indexes",
  }),
});

const toolkitMissing = new ComposioError({
  cause: new ComposioToolkitsCause({
    message: "Failed to get toolkit",
    operation: "toolkits.getBySlug",
    originalError: Option.none(),
  }),
});

const harness = ({
  personal = [],
  workspace = [],
  noAuthToolkits = ["composio_search", "weather"],
  catalogToolkits = ["composio_search", "weather", "linear", "notion", "posthog", "context7_mcp"],
  catalogDown = false,
  connectionsDown = false,
}: HarnessOptions = {}) =>
  Layer.mergeAll(
    KeyValueStore.layerMemory,
    Layer.succeed(CurrentUser, {
      memberId: MEMBER_ID,
      orgId: ORG_ID,
      userId: "user_1",
    } as never),
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.void,
      expire: () => Effect.void,
    } as unknown as RedisClientService),
    Layer.succeed(ConnectorCatalogComposio, {
      listActiveAccountsPage: ({ userIds }: { readonly userIds: ReadonlyArray<string> }) =>
        connectionsDown
          ? Effect.fail(
              new ConnectorCatalogFetchError({
                operation: "connectedAccounts.list",
                message: "Connected accounts are unavailable",
              }),
            )
          : Effect.succeed({
              items: userIds.flatMap((userId) =>
                accountsOf(userId, userId === WORKSPACE_USER_ID ? workspace : personal),
              ),
              next_cursor: null,
            }),
    } as unknown as ConnectorCatalogComposio),
    Layer.succeed(MeilisearchService, {
      multiSearch: ({
        queries,
      }: {
        readonly queries: ReadonlyArray<{ readonly filter: string }>;
      }) =>
        catalogDown
          ? Effect.fail(searchFailure)
          : Effect.succeed({
              results: [
                {
                  hits: [],
                  facetDistribution: {
                    toolkit: Object.fromEntries(
                      (queries[0]?.filter.includes("noAuth = true")
                        ? noAuthToolkits
                        : catalogToolkits
                      ).map((toolkit) => [toolkit, 1]),
                    ),
                  },
                },
              ],
            }),
    } as unknown as MeilisearchService),
    Layer.succeed(Composio, {
      toolkits: {
        getBySlug: (slug: string) =>
          slug in TOOLKIT_NAMES
            ? Effect.succeed({ name: TOOLKIT_NAMES[slug] })
            : Effect.fail(toolkitMissing),
      },
    } as unknown as Composio),
  );

describe("CheckConnections", () => {
  it.effect("lists connected apps with the scope that connected them when no app is named", () =>
    CheckConnectionsLive({ toolkitSlugs: undefined }).pipe(
      Effect.tap((results) =>
        Effect.sync(() =>
          expect(results).toEqual([
            {
              toolkitSlug: "linear",
              toolkitName: "Linear",
              isActive: true,
              isNoAuth: false,
              status: "ACTIVE",
              authType: "both",
            },
            {
              toolkitSlug: "notion",
              toolkitName: "Notion",
              isActive: true,
              isNoAuth: false,
              status: "ACTIVE",
              authType: "user",
            },
            {
              toolkitSlug: "posthog",
              toolkitName: "PostHog",
              isActive: true,
              isNoAuth: false,
              status: "ACTIVE",
              authType: "workspace",
            },
          ]),
        ),
      ),
      Effect.provide(harness({ personal: ["linear", "notion"], workspace: ["linear", "posthog"] })),
    ),
  );

  it.effect("checks named apps, including unconnected and no-auth ones", () =>
    CheckConnectionsLive({ toolkitSlugs: ["Linear", "NOTION", "weather", "web_search"] }).pipe(
      Effect.tap((results) =>
        Effect.sync(() =>
          expect(results).toEqual([
            {
              toolkitSlug: "linear",
              toolkitName: "Linear",
              isActive: true,
              isNoAuth: false,
              status: "ACTIVE",
              authType: "user",
            },
            {
              toolkitSlug: "notion",
              toolkitName: "Notion",
              isActive: false,
              isNoAuth: false,
              status: undefined,
              authType: undefined,
            },
            {
              toolkitSlug: "weather",
              toolkitName: "Weather",
              isActive: false,
              isNoAuth: true,
              status: undefined,
              authType: undefined,
            },
            {
              toolkitSlug: "web_search",
              toolkitName: "Web search",
              isActive: false,
              isNoAuth: true,
              status: undefined,
              authType: undefined,
            },
          ]),
        ),
      ),
      Effect.provide(harness({ personal: ["linear"] })),
    ),
  );

  it.effect("reports Context7, a custom app with no toolkit metadata, as it really is", () =>
    Effect.gen(function* () {
      const connected = yield* CheckConnectionsLive({ toolkitSlugs: ["context7_mcp"] }).pipe(
        Effect.provide(harness({ personal: ["context7_mcp"] })),
      );
      const unconnected = yield* CheckConnectionsLive({ toolkitSlugs: ["context7_mcp"] }).pipe(
        Effect.provide(harness()),
      );

      expect(connected).toEqual([
        {
          toolkitSlug: "context7_mcp",
          toolkitName: "context7_mcp",
          isActive: true,
          isNoAuth: false,
          status: "ACTIVE",
          authType: "user",
        },
      ]);
      expect(unconnected).toEqual([
        {
          toolkitSlug: "context7_mcp",
          toolkitName: "context7_mcp",
          isActive: false,
          isNoAuth: false,
          status: undefined,
          authType: undefined,
        },
      ]);
    }),
  );

  it.effect("leaves out a named app that does not exist", () =>
    CheckConnectionsLive({ toolkitSlugs: ["not_an_app"] }).pipe(
      Effect.tap((results) => Effect.sync(() => expect(results).toEqual([]))),
      Effect.provide(harness()),
    ),
  );

  it.effect("still reports web search as no-auth when the catalog is unreachable", () =>
    CheckConnectionsLive({ toolkitSlugs: ["web_search", "weather"] }).pipe(
      Effect.tap((results) =>
        Effect.sync(() =>
          expect(results.map(({ toolkitSlug, isNoAuth }) => ({ toolkitSlug, isNoAuth }))).toEqual([
            { toolkitSlug: "web_search", isNoAuth: true },
            { toolkitSlug: "weather", isNoAuth: false },
          ]),
        ),
      ),
      Effect.provide(harness({ catalogDown: true })),
    ),
  );

  it.effect("fails safely when the connection state cannot be read", () =>
    CheckConnectionsLive({ toolkitSlugs: undefined }).pipe(
      Effect.flip,
      Effect.tap((error) => Effect.sync(() => expect(error._tag).toBe("ToolExecutionFailedError"))),
      Effect.provide(harness({ connectionsDown: true })),
    ),
  );
});
