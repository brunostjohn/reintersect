import type { McpSnapshotTool } from "#services/mcp/client/schemas";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer, Option } from "effect";
import { MeilisearchError, MeilisearchSearchCause } from "#errors/index";
import { ConnectedToolNotFoundError } from "#services/connectedTools/execute/errors";
import { MeilisearchService } from "#services/meilisearch";
import { RedisTestLayer } from "#testFixtures/redis";
import { ConnectorCatalogComposio } from "./catalogComposio";
import { composioToolDocument } from "./catalogDocuments";
import { resolveConnectedTool } from "./catalogResolve";
import { editDistance, nearestSlugs } from "./catalogSuggest";
import { catalogTool, makeConnectorToolsIndex } from "./catalogTesting";

const actor = { memberId: "member1", orgId: "org1" };

const listTool: McpSnapshotTool = {
  name: "list_items",
  description: "List tracker items.",
  inputSchema: { type: "object", properties: { status: { type: "string" } } },
  annotations: { readOnlyHint: true },
  consented: { readOnly: true, destructive: false },
  approval: "default",
};

const trackerRow = {
  id: "connector1",
  organizationId: "org1",
  appId: null,
  slug: "tracker",
  name: "Tracker",
  url: "https://tracker.example/mcp",
  era: "Modern",
  discoverResult: null,
  status: "Active",
  registrationMode: "Cimd",
  allowlist: ["list_items"],
  toolSnapshot: [listTool],
  toolSnapshotAt: new Date(0),
  updatedAt: new Date(0),
};

const fakes = (connectors: ReadonlyArray<typeof trackerRow>) =>
  Layer.mergeAll(
    Layer.succeed(ConnectorCatalogComposio, {
      listActiveAccountsPage: ({ userIds }: { userIds: ReadonlyArray<string> }) =>
        Effect.succeed({
          items: userIds.includes("member1")
            ? [
                {
                  id: "ca_1",
                  user_id: "member1",
                  status: "ACTIVE",
                  is_disabled: false,
                  toolkit: { slug: "linear" },
                },
              ]
            : [],
          next_cursor: null,
        }),
    } as unknown as ConnectorCatalogComposio),
    Layer.succeed(PrismaService, {
      mcpConnector: { findMany: () => Effect.succeed(connectors) },
      mcpConnection: { findMany: () => Effect.succeed([]) },
    } as unknown as PrismaService),
    RedisTestLayer,
  );

const catalog = [
  composioToolDocument(
    catalogTool({
      slug: "LINEAR_GET_LINEAR_ISSUE",
      toolkit: "linear",
      name: "Get Linear issue",
      version: "20260924_00",
    }),
  ),
  composioToolDocument(
    catalogTool({
      slug: "LINEAR_LIST_LINEAR_ISSUES",
      toolkit: "linear",
      name: "List Linear issues",
    }),
  ),
  composioToolDocument(
    catalogTool({ slug: "SLACK_SEND_MESSAGE", toolkit: "slack", name: "Send Slack message" }),
  ),
];

const resolve = (slug: string, connectors = [trackerRow]) =>
  Effect.gen(function* () {
    const index = yield* makeConnectorToolsIndex(catalog);

    return yield* resolveConnectedTool({ actor, slug }).pipe(
      Effect.provide(Layer.merge(index.layer, fakes(connectors))),
    );
  });

describe("resolveConnectedTool", () => {
  it.effect("resolves a Composio slug to its pinned version, whatever its case", () =>
    Effect.gen(function* () {
      const ref = yield* resolve("linear_get_linear_issue");

      expect(ref).toMatchObject({
        source: "composio",
        slug: "LINEAR_GET_LINEAR_ISSUE",
        toolkit: "linear",
        version: "20260924_00",
      });
    }),
  );

  it.effect("resolves an old MCP key through the live connector", () =>
    Effect.gen(function* () {
      const ref = yield* resolve("mcp_tracker__list_items");

      expect(ref).toMatchObject({
        source: "mcp",
        connectorId: "connector1",
        connectorName: "Tracker",
        toolName: "list_items",
        readOnly: true,
        requiresApproval: true,
      });
    }),
  );

  it.effect("answers a gone tool with the nearest tools the actor can run", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(resolve("LINEAR_GET_ISSUE_DETAILS"));

      expect(exit).toStrictEqual(
        Exit.fail(
          new ConnectedToolNotFoundError({
            slug: "LINEAR_GET_ISSUE_DETAILS",
            didYouMean: ["LINEAR_GET_LINEAR_ISSUE", "LINEAR_LIST_LINEAR_ISSUES"],
          }),
        ),
      );
    }),
  );

  it.effect("fails with a typed, cause-free error when the catalog is unreachable", () =>
    Effect.gen(function* () {
      const failingSearch = Layer.succeed(MeilisearchService, {
        multiSearch: () =>
          Effect.fail(
            new MeilisearchError({
              cause: new MeilisearchSearchCause({
                originalError: Option.none(),
                message: "connection refused",
              }),
            }),
          ),
      } as unknown as MeilisearchService);

      const error = yield* resolveConnectedTool({ actor, slug: "LINEAR_GET_LINEAR_ISSUE" }).pipe(
        Effect.flip,
        Effect.provide(Layer.merge(failingSearch, fakes([trackerRow]))),
      );

      expect(error._tag).toBe("ConnectedToolCatalogUnavailableError");
      expect(error).toMatchObject({ dependency: "search-index" });
      expect(error).not.toHaveProperty("cause");
    }),
  );

  it.effect("treats a tool of a disabled connector as gone", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(resolve("mcp_tracker__list_items", []));

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});

describe("did-you-mean", () => {
  it("ranks the closest slugs first and keeps at most three", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
    expect(
      nearestSlugs("SENTRY_RETRIEVE_AN_ISSUE_EVENT", [
        "SENTRY_FETCH_ISSUE_EVENT_BY_ID",
        "SENTRY_RETRIEVE_ISSUE_EVENTS_BY_ID",
        "LINEAR_GET_LINEAR_ISSUE",
        "SENTRY_LIST_ORGANIZATIONS",
        "GMAIL_SEND_EMAIL",
      ]),
    ).toEqual([
      "SENTRY_RETRIEVE_ISSUE_EVENTS_BY_ID",
      "SENTRY_FETCH_ISSUE_EVENT_BY_ID",
      "SENTRY_LIST_ORGANIZATIONS",
    ]);
  });
});
