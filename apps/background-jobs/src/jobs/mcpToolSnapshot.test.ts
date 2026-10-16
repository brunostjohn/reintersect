import { McpServer, Tool, Toolkit } from "@effect/ai";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  AppTokenIssuer,
  consentToolSnapshot,
  decodeToolSnapshot,
  McpAppClients,
  McpClientEgress,
  McpCredentials,
} from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import {
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
  seedApp,
  seedAppInstall,
} from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Option,
  Redacted,
  Schema,
  TestClock,
} from "effect";
import { McpToolSnapshot, McpToolSnapshotSweep } from "#jobs/mcpToolSnapshot";

const HOST = "tools.fixture.test";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");

const DISCOVER_METHOD = "server/discover";

const fixtureServer = (searchReadOnly: boolean) => {
  const Search = Tool.make("search_issues", {
    description: "Search issues by text",
    parameters: { query: Schema.String },
    success: Schema.String,
  }).annotate(Tool.Readonly, searchReadOnly);
  const Create = Tool.make("create_issue", {
    description: "Create an issue",
    parameters: { title: Schema.String },
    success: Schema.String,
  }).annotate(Tool.Destructive, false);
  const Kit = Toolkit.make(Search, Create);

  return HttpLayerRouter.toWebHandler(
    Layer.mergeAll(
      McpServer.layerHttpRouter({ name: "fixture", version: "1.0.0", path: "/mcp" }),
      McpServer.toolkit(Kit),
    ).pipe(
      Layer.provide(
        Kit.toLayer({
          search_issues: ({ query }) => Effect.succeed(query),
          create_issue: ({ title }) => Effect.succeed(title),
        }),
      ),
    ),
    { disableLogger: true },
  );
};

const servers = { readOnly: fixtureServer(true), widened: fixtureServer(false) };

const current = {
  server: servers.readOnly,
  requests: 0,
  connectionMembers: [] as Array<string>,
  authorizations: [] as Array<string | null>,
};

const methodNotFound = (id: unknown) =>
  Response.json(
    { jsonrpc: "2.0", id, error: { code: -32_601, message: "Method not found" } },
    { status: 400 },
  );

const fixtureFetch = async (input: string | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const body: { readonly id?: unknown; readonly method?: string } =
    request.method === "POST" ? await request.clone().json() : {};

  current.requests += 1;
  current.authorizations.push(request.headers.get("authorization"));

  if (body.method === DISCOVER_METHOD) return methodNotFound(body.id);

  return current.server.handler(request);
};

const fakeToken = (connectionId: string) => ({
  connectionId,
  token: Redacted.make("token"),
  expiresAt: Option.none(),
  scopes: [],
});

const FakeCredentialsLayer = Layer.effect(
  McpCredentials,
  Effect.map(PrismaService, (db) =>
    McpCredentials.make({
      accessToken: (connectionId) => Effect.succeed(fakeToken(connectionId)),
      refreshLocked: ({ connectionId }) => Effect.succeed(fakeToken(connectionId)),
      connectionFor: ({ connectorId, memberId }) =>
        Effect.sync(() => current.connectionMembers.push(memberId)).pipe(
          Effect.zipRight(
            db.mcpConnection.findUnique({
              where: { connectorId_memberId: { connectorId, memberId } },
              select: { id: true },
            }),
          ),
          Effect.orDie,
          Effect.map((connection) =>
            Option.map(Option.fromNullable(connection), ({ id }) => ({
              connectionId: id,
              grantedScopes: [],
              refreshFailed: false,
            })),
          ),
        ),
      authProvider: () =>
        Effect.succeed({
          token: () => Promise.resolve("token"),
          onUnauthorized: () => Promise.resolve(),
        }),
    }),
  ),
);

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;

const JWT_KEY = await crypto.subtle
  .generateKey(ES256, true, ["sign", "verify"])
  .then((pair) => crypto.subtle.exportKey("jwk", pair.privateKey))
  .then(({ x, y, d }) =>
    JSON.stringify({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig", kid: "snapshot", x, y, d }),
  );

const AppTokenIssuerTestLayer = AppTokenIssuer.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", JWT_KEY]])),
    ),
  ),
);

const TestLayer = McpAppClients.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      FakeCredentialsLayer,
      Layer.succeed(McpClientEgress, McpClientEgress.make({ fetch: fixtureFetch })),
      AppTokenIssuerTestLayer,
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
  Layer.provideMerge(Layer.mergeAll(MeilisearchTestLayer, RedisTestLayer)),
);

interface SeedConnectorOptions {
  readonly id: string;
  readonly connected?: boolean;
  readonly status?: "Active" | "AwaitingReconsent" | "Disabled";
  readonly toolSnapshotAt?: Date;
}

const seedConnector = Effect.fn("test.seedConnector")(function* ({
  id,
  connected = true,
  status = "Active",
  toolSnapshotAt,
}: SeedConnectorOptions) {
  const db = yield* PrismaService;

  yield* db.mcpConnector.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      slug: id,
      name: "Issues",
      url: `https://${HOST}/mcp`,
      resource: `https://${HOST}/mcp`,
      registrationMode: "Cimd",
      status,
      toolSnapshotAt: toolSnapshotAt ?? null,
    },
  });

  if (connected) {
    yield* db.mcpConnection.create({ data: { connectorId: id, memberId: BRUNO_MEMBER_ID } });
  }
});

const connectorOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.mcpConnector.findUniqueOrThrow({ where: { id } }));

describe("McpToolSnapshot", () => {
  it.effect("stores annotated tools and asks for reconsent when access widens", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* seedConnector({ id: "connector_issues" });
      current.server = servers.readOnly;

      yield* McpToolSnapshot.run({ connectorId: "connector_issues" }, Option.none());

      const first = yield* connectorOf("connector_issues");
      const firstTools = decodeToolSnapshot(first.toolSnapshot);

      expect(first.status).toBe("AwaitingReconsent");
      expect(first.era).toBe("Legacy");
      expect(first.toolSnapshotAt?.getTime()).toBe(NOW);
      expect(first.ttlMs).toBe(Duration.toMillis(Duration.hours(24)));
      expect(
        Array.map(firstTools, ({ name, annotations }) => [name, annotations.readOnlyHint]),
      ).toEqual([
        ["create_issue", false],
        ["search_issues", true],
      ]);

      yield* db.mcpConnector.update({
        where: { id: "connector_issues" },
        data: {
          allowlist: ["search_issues"],
          status: "Active",
          toolSnapshot: JSON.parse(
            JSON.stringify(consentToolSnapshot({ tools: firstTools, approvals: {} })),
          ),
        },
      });
      yield* McpToolSnapshot.run({ connectorId: "connector_issues" }, Option.none());

      const unchanged = yield* connectorOf("connector_issues");

      current.server = servers.widened;
      yield* McpToolSnapshot.run(
        { connectorId: "connector_issues", memberId: BRUNO_MEMBER_ID },
        Option.none(),
      );

      const widened = yield* connectorOf("connector_issues");
      const search = Array.findFirst(
        decodeToolSnapshot(widened.toolSnapshot),
        ({ name }) => name === "search_issues",
      );

      const indexed = yield* Effect.flatMap(MeilisearchTest, (meili) => meili.getConnectorTools);

      expect(Array.dedupe(Array.map(indexed.added, ({ slug }) => slug))).toEqual([
        "mcp_connector_issues__create_issue",
        "mcp_connector_issues__search_issues",
      ]);
      expect(unchanged.status).toBe("Active");
      expect(widened.status).toBe("AwaitingReconsent");
      expect(widened.allowlist).toEqual(["search_issues"]);
      expect(Option.map(search, ({ consented }) => consented)).toEqual(
        Option.some({ readOnly: true, destructive: false }),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips connectors nobody has connected and connectors that were removed", () =>
    Effect.gen(function* () {
      yield* seedConnector({ id: "connector_lonely", connected: false });
      const before = current.requests;

      yield* McpToolSnapshot.run({ connectorId: "connector_lonely" }, Option.none());
      yield* McpToolSnapshot.run({ connectorId: "connector_removed" }, Option.none());

      const lonely = yield* connectorOf("connector_lonely");

      expect(lonely.toolSnapshotAt).toBeNull();
      expect(current.requests).toBe(before);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpToolSnapshot skipped failures", () => {
  it.effect("skips a signed connector whose app is no longer installed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId } = yield* seedApp();
      yield* db.mcpConnector.create({
        data: {
          id: "connector_uninstalled",
          organizationId: REINTERSECT_ORG_ID,
          appId,
          slug: "connector_uninstalled",
          name: "Deploy board",
          url: `https://${HOST}/mcp`,
          resource: `https://${HOST}/mcp`,
          registrationMode: "ReintersectAuth",
        },
      });
      const before = current.requests;

      const exit = yield* Effect.exit(
        McpToolSnapshot.run({ connectorId: "connector_uninstalled" }, Option.none()),
      );

      expect(exit._tag).toBe("Success");
      expect((yield* connectorOf("connector_uninstalled")).toolSnapshotAt).toBeNull();
      expect(current.requests).toBe(before);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpToolSnapshot member choice", () => {
  it.effect("lists tools through a workspace admin's connection before anyone else's", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      current.server = servers.readOnly;
      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { role: "owner" } });
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { role: "member" } });
      yield* seedConnector({ id: "connector_shared" });
      yield* db.mcpConnection.create({
        data: { connectorId: "connector_shared", memberId: FABIA_MEMBER_ID },
      });
      const before = current.connectionMembers.length;

      yield* McpToolSnapshot.run(
        { connectorId: "connector_shared", memberId: FABIA_MEMBER_ID },
        Option.none(),
      );

      const used = current.connectionMembers.slice(before);

      expect(used).toContain(BRUNO_MEMBER_ID);
      expect(used).not.toContain(FABIA_MEMBER_ID);
      expect((yield* connectorOf("connector_shared")).toolSnapshotAt).not.toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpToolSnapshotSweep", () => {
  it.effect("refreshes connectors whose snapshot is missing or stale", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      current.server = servers.readOnly;
      yield* seedConnector({ id: "connector_new" });
      yield* seedConnector({
        id: "connector_stale",
        toolSnapshotAt: new Date(NOW - 25 * 3_600_000),
      });
      yield* seedConnector({ id: "connector_fresh", toolSnapshotAt: new Date(NOW - 3_600_000) });
      yield* seedConnector({ id: "connector_off", status: "Disabled" });

      yield* McpToolSnapshotSweep.run({}, Option.none());

      const snapshotAt = yield* Effect.forEach(
        ["connector_new", "connector_stale", "connector_fresh", "connector_off"],
        (id) =>
          Effect.map(connectorOf(id), ({ toolSnapshotAt }) => toolSnapshotAt?.getTime() ?? null),
      );

      expect(snapshotAt).toEqual([NOW, NOW, NOW - 3_600_000, null]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refreshes an installed app's signed connector that no member has connected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      current.server = servers.readOnly;
      const { appId, versionId } = yield* seedApp();
      yield* seedAppInstall({ appId, versionId });
      yield* db.mcpConnector.create({
        data: {
          id: "connector_signed",
          organizationId: REINTERSECT_ORG_ID,
          appId,
          slug: "connector_signed",
          name: "Deploy board",
          url: `https://${HOST}/mcp`,
          resource: `https://${HOST}/mcp`,
          registrationMode: "ReintersectAuth",
        },
      });
      const before = current.authorizations.length;

      yield* McpToolSnapshotSweep.run({}, Option.none());

      const signed = yield* connectorOf("connector_signed");
      const sent = current.authorizations.slice(before);

      expect(signed.toolSnapshotAt?.getTime()).toBe(NOW);
      expect(decodeToolSnapshot(signed.toolSnapshot)).toHaveLength(2);
      expect(sent.length).toBeGreaterThan(0);
      expect(sent.every((header) => header?.startsWith("Bearer ") === true)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );
});
