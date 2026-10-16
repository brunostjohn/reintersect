import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database";
import {
  McpConnectorNotFoundError,
  McpOAuthDiscoveryError,
  McpOAuthRegistrationError,
} from "@reintersect/effect/services";
import { PosthogTest, RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer, Option, type Record, Redacted } from "effect";
import { vi } from "vitest";
import { AppsDisabledError } from "#apps/registry/errors";
import {
  ADMIN,
  actingAs,
  MEMBER,
  OWNER,
  RegistryTestLayer,
  seedRegistryApp,
} from "#apps/registry/testFixtures";
import { takeOneTime } from "#connect/oneTimeStore";
import { UnauthorizedError } from "#errors/index";
import { MCP_APP_CONNECT_START_PATH, mcpAppConnectStarts } from "./appConnect";
import {
  McpConnectorApprovalNotAllowedError,
  McpConnectorDuplicateError,
  McpConnectorManagedByAppError,
  McpConnectorSnapshotChangedError,
  McpConnectorToolUnknownError,
} from "./errors";
import { McpConnectorsRPCLive } from "./handlers";
import { McpConnectorsRPC } from "./rpc";
import { LINEAR_MCP_URL, STATIC_MCP_URL } from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(flagState.enabled),
}));

const SNAPSHOT_AT = new Date("2026-10-04T10:00:00.000Z");

const TestLayer = Layer.merge(RegistryTestLayer, RedisTestLayer);

const handler = <K extends Parameters<typeof McpConnectorsRPC.accessHandler>[0]>(tag: K) =>
  McpConnectorsRPC.accessHandler(tag).pipe(Effect.provide(McpConnectorsRPCLive));

const toolIndexSyncs = Effect.map(
  Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs),
  (jobs) =>
    Array.filterMap(jobs, ({ jobId, payload }) =>
      jobId === "sync-mcp-connector-tools" ? Option.some(payload) : Option.none(),
    ),
);

const toolEntry = (name: string, annotations: Record<string, boolean>) => ({
  name,
  inputSchema: { type: "object", properties: {} },
  annotations,
  consented: null,
  approval: "default",
});

interface SeedConnectorOptions {
  readonly id: string;
  readonly organizationId?: string;
  readonly appId?: string;
}

const seedConnector = Effect.fn("test.seedMcpConnector")(function* ({
  id,
  organizationId = REINTERSECT_ORG_ID,
  appId,
}: SeedConnectorOptions) {
  const db = yield* PrismaService;

  return yield* db.mcpConnector.create({
    data: {
      id,
      organizationId,
      appId: appId ?? null,
      slug: id,
      name: "Issues",
      url: `https://${id}.example/mcp`,
      resource: `https://${id}.example/mcp`,
      registrationMode: "Cimd",
      status: "AwaitingReconsent",
      toolSnapshotAt: SNAPSHOT_AT,
      toolSnapshot: [
        toolEntry("search_issues", { readOnlyHint: true }),
        toolEntry("create_issue", { destructiveHint: false }),
        toolEntry("delete_issue", {}),
      ],
    },
  });
});

describe("McpConnectorsRPC access", () => {
  it.effect("is limited to workspace owners and admins behind the integrations flag", () =>
    Effect.gen(function* () {
      const asMember = yield* handler("ListMcpConnectorSnapshots").pipe(
        Effect.provide(actingAs(MEMBER)),
      );
      const asAdmin = yield* handler("ListMcpConnectorSnapshots").pipe(
        Effect.provide(actingAs(ADMIN)),
      );

      const member = yield* Effect.exit(asMember(undefined, Headers.empty));
      flagState.enabled = false;
      const disabled = yield* Effect.exit(asAdmin(undefined, Headers.empty));
      flagState.enabled = true;

      expect(member).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only workspace owners and admins can manage MCP servers",
          }),
        ),
      );
      expect(disabled).toStrictEqual(Exit.fail(new AppsDisabledError()));
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpConnectorsRPC.AddMcpConnector", () => {
  it.effect("adds a server from its URL, records the issuer and captures the outcome", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const add = yield* handler("AddMcpConnector").pipe(Effect.provide(actingAs(OWNER)));

      const first = yield* add({ url: LINEAR_MCP_URL, name: "Linear" }, Headers.empty);
      const second = yield* add(
        {
          url: STATIC_MCP_URL,
          name: "Linear",
          staticClient: { clientId: "client_1", clientSecret: Redacted.make("s3cret") },
        },
        Headers.empty,
      );
      const duplicate = yield* add({ url: LINEAR_MCP_URL }, Headers.empty).pipe(Effect.exit);
      const undiscoverable = yield* add(
        { url: STATIC_MCP_URL.replace("/mcp", "/v2/mcp") },
        Headers.empty,
      ).pipe(Effect.exit);
      const stored = yield* db.mcpConnector.findUniqueOrThrow({
        where: { id: second.id },
        include: { secret: true },
      });
      const events = yield* posthog.getCapturedEvents;
      const syncs = yield* toolIndexSyncs;

      expect(syncs).toEqual([{ connectorId: first.id }, { connectorId: second.id }]);
      expect(first).toMatchObject({
        name: "Linear",
        slug: "linear",
        url: LINEAR_MCP_URL,
        appId: null,
        status: "active",
        registrationMode: "cimd",
        scopesSupported: ["read", "write"],
        toolSnapshotAt: null,
      });
      expect(second).toMatchObject({ slug: "linear-2", registrationMode: "static" });
      expect(stored).toMatchObject({
        issuer: "https://static.example",
        staticClientId: "client_1",
        createdByMemberId: OWNER.memberId,
        secret: { staticClientSecretEnvelope: `sealed:${second.id}` },
      });
      expect(duplicate).toStrictEqual(
        Exit.fail(new McpConnectorDuplicateError({ connectorId: first.id })),
      );
      expect(undiscoverable).toStrictEqual(
        Exit.fail(new McpOAuthDiscoveryError({ reason: "ProtectedResourceMetadataMissing" })),
      );
      expect(
        Array.filter(events, ({ event }) => event === "mcp_connector_added").map(
          ({ properties }) => properties,
        ),
      ).toEqual([
        expect.objectContaining({
          connector_id: first.id,
          connector_kind: "custom",
          registration_mode: "cimd",
        }),
        expect.objectContaining({
          connector_id: second.id,
          connector_kind: "custom",
          registration_mode: "static",
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks for a static client when the server supports neither CIMD nor DCR", () =>
    Effect.gen(function* () {
      const add = yield* handler("AddMcpConnector").pipe(Effect.provide(actingAs(OWNER)));

      const refused = yield* Effect.exit(add({ url: STATIC_MCP_URL }, Headers.empty));

      expect(refused).toStrictEqual(
        Exit.fail(new McpOAuthRegistrationError({ reason: "Unsupported" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpConnectorsRPC tools and lifecycle", () => {
  it.effect("consents to the reviewed snapshot with an allowlist and per-action overrides", () =>
    Effect.gen(function* () {
      yield* seedConnector({ id: "connector_issues" });

      const update = yield* handler("UpdateMcpConnectorTools").pipe(
        Effect.provide(actingAs(ADMIN)),
      );

      const stale = yield* Effect.exit(
        update(
          { connectorId: "connector_issues", snapshotAt: null, allowlist: [], approvals: [] },
          Headers.empty,
        ),
      );
      const unknown = yield* Effect.exit(
        update(
          {
            connectorId: "connector_issues",
            snapshotAt: SNAPSHOT_AT,
            allowlist: ["search_issues", "drop_database"],
            approvals: [],
          },
          Headers.empty,
        ),
      );
      const destructiveNever = yield* Effect.exit(
        update(
          {
            connectorId: "connector_issues",
            snapshotAt: SNAPSHOT_AT,
            allowlist: ["delete_issue"],
            approvals: [{ tool: "delete_issue", approval: "never" }],
          },
          Headers.empty,
        ),
      );
      const updated = yield* update(
        {
          connectorId: "connector_issues",
          snapshotAt: SNAPSHOT_AT,
          allowlist: ["search_issues", "create_issue"],
          approvals: [
            { tool: "search_issues", approval: "always" },
            { tool: "create_issue", approval: "never" },
          ],
        },
        Headers.empty,
      );

      expect(stale).toStrictEqual(
        Exit.fail(new McpConnectorSnapshotChangedError({ connectorId: "connector_issues" })),
      );
      expect(unknown).toStrictEqual(
        Exit.fail(
          new McpConnectorToolUnknownError({
            connectorId: "connector_issues",
            tools: ["drop_database"],
          }),
        ),
      );
      expect(destructiveNever).toStrictEqual(
        Exit.fail(
          new McpConnectorApprovalNotAllowedError({
            connectorId: "connector_issues",
            tools: ["delete_issue"],
          }),
        ),
      );
      expect(yield* toolIndexSyncs).toEqual([{ connectorId: "connector_issues" }]);
      expect(updated.connector.status).toBe("active");
      expect(
        Array.map(updated.tools, ({ name, allowed, approval, requiresApproval, reconsent }) => ({
          name,
          allowed,
          approval,
          requiresApproval,
          reconsent,
        })),
      ).toEqual([
        {
          name: "search_issues",
          allowed: true,
          approval: "always",
          requiresApproval: true,
          reconsent: [],
        },
        {
          name: "create_issue",
          allowed: true,
          approval: "never",
          requiresApproval: false,
          reconsent: [],
        },
        {
          name: "delete_issue",
          allowed: false,
          approval: "default",
          requiresApproval: true,
          reconsent: [],
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("disables, re-enables, refreshes and removes custom servers only", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;
      const posthog = yield* PosthogTest;

      const app = yield* seedRegistryApp();
      yield* seedConnector({ id: "connector_custom" });
      yield* seedConnector({ id: "connector_app", appId: app.id });
      yield* seedConnector({ id: "connector_elsewhere", organizationId: SANDBOX_ORG_ID });
      yield* db.mcpConnection.create({
        data: { connectorId: "connector_custom", memberId: ADMIN.memberId },
      });

      const setEnabled = yield* handler("SetMcpConnectorEnabled").pipe(
        Effect.provide(actingAs(ADMIN)),
      );
      const remove = yield* handler("RemoveMcpConnector").pipe(Effect.provide(actingAs(ADMIN)));
      const refresh = yield* handler("RefreshMcpConnectorSnapshot").pipe(
        Effect.provide(actingAs(ADMIN)),
      );
      const list = yield* handler("ListMcpConnectorSnapshots").pipe(
        Effect.provide(actingAs(ADMIN)),
      );

      const disabled = yield* setEnabled(
        { connectorId: "connector_custom", enabled: false },
        Headers.empty,
      );
      const enabled = yield* setEnabled(
        { connectorId: "connector_custom", enabled: true },
        Headers.empty,
      );
      yield* refresh({ connectorId: "connector_custom" }, Headers.empty);
      const listed = yield* list(undefined, Headers.empty);
      const managed = yield* remove({ connectorId: "connector_app" }, Headers.empty).pipe(
        Effect.exit,
      );
      const elsewhere = yield* remove({ connectorId: "connector_elsewhere" }, Headers.empty).pipe(
        Effect.exit,
      );
      yield* remove({ connectorId: "connector_custom" }, Headers.empty);
      const remaining = yield* db.mcpConnector.findMany({
        select: { id: true },
        orderBy: { id: "asc" },
      });
      const scheduled = yield* jobs.getScheduledJobs;
      const removals = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "mcp_connector_removed",
      );

      expect(disabled.status).toBe("disabled");
      expect(enabled.status).toBe("awaiting-reconsent");
      expect(Array.map(listed, ({ connector }) => connector.id).sort()).toEqual([
        "connector_app",
        "connector_custom",
      ]);
      expect(managed).toStrictEqual(
        Exit.fail(new McpConnectorManagedByAppError({ connectorId: "connector_app" })),
      );
      expect(elsewhere).toStrictEqual(
        Exit.fail(new McpConnectorNotFoundError({ connectorId: "connector_elsewhere" })),
      );
      expect(Array.map(remaining, ({ id }) => id)).toEqual([
        "connector_app",
        "connector_elsewhere",
      ]);
      expect(scheduled).toContainEqual(
        expect.objectContaining({
          jobId: "mcp-tool-snapshot",
          payload: { connectorId: "connector_custom", memberId: ADMIN.memberId },
        }),
      );
      expect(yield* toolIndexSyncs).toEqual([
        { connectorId: "connector_custom" },
        { connectorId: "connector_custom" },
        { connectorId: "connector_custom" },
      ]);
      expect(removals).toHaveLength(1);
      expect(removals[0]).toMatchObject({
        distinctId: ADMIN.userId,
        properties: {
          connector_id: "connector_custom",
          connector_kind: "custom",
          connection_count: 1,
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpConnectorsRPC.DisconnectMcpConnection", () => {
  it.effect("removes only the calling member's connection in their workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const app = yield* seedRegistryApp();
      yield* seedConnector({ id: "connector_custom" });
      yield* seedConnector({ id: "connector_app", appId: app.id });
      yield* seedConnector({ id: "connector_elsewhere", organizationId: SANDBOX_ORG_ID });
      yield* db.mcpConnection.createMany({
        data: [
          { connectorId: "connector_custom", memberId: MEMBER.memberId },
          { connectorId: "connector_custom", memberId: ADMIN.memberId },
          { connectorId: "connector_app", memberId: MEMBER.memberId },
          { connectorId: "connector_elsewhere", memberId: MEMBER.memberId },
        ],
      });

      const disconnect = yield* handler("DisconnectMcpConnection").pipe(
        Effect.provide(actingAs(MEMBER)),
      );

      yield* disconnect({ connectorId: "connector_custom" }, Headers.empty);
      yield* disconnect({ connectorId: "connector_custom" }, Headers.empty);
      yield* disconnect({ connectorId: "connector_app" }, Headers.empty);
      const elsewhere = yield* disconnect(
        { connectorId: "connector_elsewhere" },
        Headers.empty,
      ).pipe(Effect.exit);
      flagState.enabled = false;
      const disabled = yield* disconnect({ connectorId: "connector_custom" }, Headers.empty).pipe(
        Effect.exit,
      );
      flagState.enabled = true;
      const remaining = yield* db.mcpConnection.findMany({
        select: { connectorId: true, memberId: true },
        orderBy: { connectorId: "asc" },
      });
      const disconnections = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "mcp_connection_disconnected",
      );

      expect(elsewhere).toStrictEqual(
        Exit.fail(new McpConnectorNotFoundError({ connectorId: "connector_elsewhere" })),
      );
      expect(disabled).toStrictEqual(Exit.fail(new AppsDisabledError()));
      expect(remaining).toEqual([
        { connectorId: "connector_custom", memberId: ADMIN.memberId },
        { connectorId: "connector_elsewhere", memberId: MEMBER.memberId },
      ]);
      expect(disconnections).toEqual([
        expect.objectContaining({
          distinctId: MEMBER.userId,
          properties: expect.objectContaining({
            connector_id: "connector_custom",
            connector_kind: "custom",
          }),
        }),
        expect.objectContaining({
          distinctId: MEMBER.userId,
          properties: expect.objectContaining({
            connector_id: "connector_app",
            connector_kind: "app",
          }),
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("McpConnectorsRPC.StartMcpConnection", () => {
  it.effect("issues a short-lived, single-use start link bound to the member and connector", () =>
    Effect.gen(function* () {
      yield* seedConnector({ id: "connector_custom" });
      yield* seedConnector({ id: "connector_elsewhere", organizationId: SANDBOX_ORG_ID });

      const start = yield* handler("StartMcpConnection").pipe(Effect.provide(actingAs(MEMBER)));

      const started = yield* start(
        {
          connectorId: "connector_custom",
          scope: "write",
          turn: { conversationId: "conversation_1", toolCallId: "call_1" },
        },
        Headers.empty,
      );
      const elsewhere = yield* Effect.exit(
        start({ connectorId: "connector_elsewhere" }, Headers.empty),
      );
      const url = new URL(started.url);
      const token = url.searchParams.get("token") ?? "";
      const ttl = yield* runRedisCommand((connection) =>
        connection.ttl(`reintersect::connect::mcp-app-connect-start::{${token}}`),
      );
      const first = yield* takeOneTime({ store: mcpAppConnectStarts, id: token });
      const second = yield* takeOneTime({ store: mcpAppConnectStarts, id: token });

      expect(url.pathname).toBe(MCP_APP_CONNECT_START_PATH);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/u);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(120);
      expect(Option.getOrThrow(first)).toEqual({
        userId: MEMBER.userId,
        memberId: MEMBER.memberId,
        organizationId: REINTERSECT_ORG_ID,
        connectorId: "connector_custom",
        scope: "write",
        conversationId: "conversation_1",
        toolCallId: "call_1",
      });
      expect(Option.isNone(second)).toBe(true);
      expect(elsewhere).toStrictEqual(
        Exit.fail(new McpConnectorNotFoundError({ connectorId: "connector_elsewhere" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});
