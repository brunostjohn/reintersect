import type { ComposioConnections, ConnectedToolsSearchActor } from "./catalogTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Record } from "effect";
import { RedisClientService } from "#services/redis";
import { readMcpRunnableConnectors, readRunnableScope } from "./catalogAccess";
import { ConnectorCatalogComposio } from "./catalogComposio";
import { readComposioConnections } from "./catalogConnections";

const ACTOR = { memberId: "member1", orgId: "org1" };

const ACCOUNTS: Readonly<Record<string, ReadonlyArray<string>>> = {
  member1: ["gmail", "github", "notion"],
  "workspace-org1": ["notion", "linear"],
};

const accountItems = (userId: string) =>
  Array.map(ACCOUNTS[userId] ?? [], (toolkit) => ({
    id: `ca_${userId}_${toolkit}`,
    user_id: userId,
    status: "ACTIVE",
    is_disabled: false,
    toolkit: { slug: toolkit },
  }));

const connectorRow = (id: string, slug: string) => ({
  id,
  organizationId: "org1",
  appId: null,
  slug,
  name: slug,
  url: `https://${slug}.example/mcp`,
  era: "Modern",
  discoverResult: null,
  status: "Active",
  registrationMode: "Cimd",
  allowlist: [],
  toolSnapshot: [],
  toolSnapshotAt: null,
  updatedAt: new Date(0),
});

const CONNECTORS = [
  connectorRow("connector-granola", "granola"),
  connectorRow("connector-tracker", "tracker"),
];

interface ConnectorQuery {
  readonly where: { readonly id?: { readonly in: ReadonlyArray<string> } };
}

const fakes = Layer.mergeAll(
  Layer.succeed(ConnectorCatalogComposio, {
    listActiveAccountsPage: ({ userIds }: { userIds: ReadonlyArray<string> }) =>
      Effect.succeed({ items: Array.flatMap(userIds, accountItems), next_cursor: null }),
  } as unknown as ConnectorCatalogComposio),
  Layer.succeed(PrismaService, {
    mcpConnector: {
      findMany: ({ where }: ConnectorQuery) =>
        Effect.succeed(
          Array.filter(CONNECTORS, (row) =>
            Option.match(Option.fromNullable(where.id), {
              onNone: () => true,
              onSome: (ids) => Array.contains(ids.in, row.id),
            }),
          ),
        ),
    },
    mcpConnection: {
      findMany: () =>
        Effect.succeed([
          { connectorId: "connector-granola" },
          { connectorId: "connector-tracker" },
        ]),
    },
  } as unknown as PrismaService),
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(true),
    has: () => Effect.succeed(false),
  } as unknown as RedisClientService),
);

const authTypes = (connections: ComposioConnections) =>
  Record.fromEntries(
    Array.map([...connections.values()], ({ toolkit, authType }) => [toolkit, authType] as const),
  );

const composioOf = (actor: ConnectedToolsSearchActor) =>
  readComposioConnections(actor).pipe(Effect.map(authTypes), Effect.provide(fakes));

const mcpConnectorIdsOf = (actor: ConnectedToolsSearchActor) =>
  readMcpRunnableConnectors(actor).pipe(
    Effect.map((connectors) => Array.map(connectors, ({ connectorId }) => connectorId)),
    Effect.provide(fakes),
  );

describe("personal allowlist", () => {
  it.effect("keeps every personal connection when there's no allowlist", () =>
    Effect.gen(function* () {
      expect(yield* composioOf(ACTOR)).toEqual({
        gmail: "user",
        github: "user",
        notion: "both",
        linear: "workspace",
      });
      expect(yield* composioOf({ ...ACTOR, personalAllowlist: Option.none() })).toEqual({
        gmail: "user",
        github: "user",
        notion: "both",
        linear: "workspace",
      });
    }),
  );

  it.effect("reads only allowlisted personal toolkits and every workspace connection", () =>
    Effect.gen(function* () {
      const connections = yield* composioOf({
        ...ACTOR,
        personalAllowlist: Option.some([
          { source: "composio", key: "gmail" },
          { source: "integration", key: "GitHub" },
          { source: "mcp", key: "notion" },
        ]),
      });

      expect(connections).toEqual({
        gmail: "user",
        github: "user",
        notion: "workspace",
        linear: "workspace",
      });
    }),
  );

  it.effect("reads only workspace connections with an empty allowlist", () =>
    Effect.gen(function* () {
      expect(yield* composioOf({ ...ACTOR, personalAllowlist: Option.some([]) })).toEqual({
        notion: "workspace",
        linear: "workspace",
      });
    }),
  );

  it.effect("offers only the MCP connectors the member allowlisted", () =>
    Effect.gen(function* () {
      expect(yield* mcpConnectorIdsOf(ACTOR)).toEqual(["connector-granola", "connector-tracker"]);
      expect(
        yield* mcpConnectorIdsOf({
          ...ACTOR,
          personalAllowlist: Option.some([
            { source: "mcp", key: "connector-granola" },
            { source: "composio", key: "connector-tracker" },
          ]),
        }),
      ).toEqual(["connector-granola"]);
      expect(yield* mcpConnectorIdsOf({ ...ACTOR, personalAllowlist: Option.some([]) })).toEqual(
        [],
      );
    }),
  );

  it.effect("offers no MCP connectors to a workspace-only reader", () =>
    Effect.gen(function* () {
      expect(
        yield* mcpConnectorIdsOf({
          ...ACTOR,
          personalConnections: false,
          personalAllowlist: Option.some([{ source: "mcp", key: "connector-granola" }]),
        }),
      ).toEqual([]);
    }),
  );
});

describe("readRunnableScope", () => {
  it.effect("carries a read-only reader into the scope", () =>
    Effect.gen(function* () {
      const readOnly = yield* readRunnableScope({
        actor: { ...ACTOR, readOnly: true },
        mode: "unattended",
      }).pipe(Effect.provide(fakes));
      const writable = yield* readRunnableScope({ actor: ACTOR, mode: "unattended" }).pipe(
        Effect.provide(fakes),
      );

      expect(readOnly.readOnly).toBe(true);
      expect(writable.readOnly).toBe(false);
    }),
  );
});
