import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import {
  AnalyticsService,
  Composio,
  ComposioExecuteClient,
  ConnectedToolExecuteCatalog,
  ConnectorCatalogComposio,
  Integrations,
  McpAppClients,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Fiber, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import {
  CONNECTIONS_LOAD_TIMEOUT,
  loadCircleAgentConnections,
  loadUnpromptedConnections,
} from "./connections";

const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const member = vi.hoisted(() => ({ refresh: vi.fn() }));

const workspace = vi.hoisted(() => ({ refresh: vi.fn() }));

const connected = vi.hoisted(() => ({ make: vi.fn() }));

const flags = vi.hoisted(() => ({ integrations: vi.fn() }));

const memberIntegrations = vi.hoisted(() => ({ ensureFresh: vi.fn() }));

const prisma = vi.hoisted(() => ({ member: vi.fn(), grants: vi.fn() }));

vi.mock("#ai/agentTurnContext", () => ({ refreshIntegrations: member.refresh }));

vi.mock("#ai/tools/integrations/flag", () => ({ integrationsEnabled: flags.integrations }));

vi.mock("#ai/connectedTools/index", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  makeConnectedTools: connected.make,
}));

const ServiceStubs = Layer.mergeAll(
  Layer.succeed(WorkspaceIntegrations, { ensureFreshForOrg: workspace.refresh } as never),
  Layer.succeed(AnalyticsService, {} as never),
  Layer.succeed(Composio, {} as never),
  Layer.succeed(ComposioExecuteClient, {} as never),
  Layer.succeed(ConnectedToolExecuteCatalog, {} as never),
  Layer.succeed(ConnectorCatalogComposio, {} as never),
  Layer.succeed(Integrations, { ensureFreshForMember: memberIntegrations.ensureFresh } as never),
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(McpAppClients, {} as never),
  Layer.succeed(MeilisearchService, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(PrismaService, {
    member: { findFirst: prisma.member },
    memberProactiveReadGrant: { findMany: prisma.grants },
  } as never),
  Layer.succeed(RedisClientService, {} as never),
);

const CONNECTED_TOOLS = {
  SearchConnectorTools: { description: "search" },
  GetConnectorToolSchemas: { description: "schemas" },
  ExecuteConnectorTools: { description: "execute" },
};

beforeEach(() => {
  member.refresh.mockReset();
  workspace.refresh.mockReset();
  connected.make.mockReset();
  flags.integrations.mockReset();
  memberIntegrations.ensureFresh.mockReset();
  prisma.member.mockReset();
  prisma.grants.mockReset();
  member.refresh.mockReturnValue(Effect.void);
  memberIntegrations.ensureFresh.mockReturnValue(Effect.succeed([]));
  prisma.member.mockReturnValue(Effect.succeed({ userId: USER.userId }));
  prisma.grants.mockReturnValue(Effect.succeed([]));
  flags.integrations.mockReturnValue(Effect.succeed(true));
  workspace.refresh.mockReturnValue(Effect.succeed([]));
  connected.make.mockReturnValue(Effect.succeed(CONNECTED_TOOLS));
});

describe("loadCircleAgentConnections", () => {
  it.effect("offers the three connected tools, unattended, over the member's connections", () =>
    Effect.gen(function* () {
      const connections = yield* loadCircleAgentConnections({ user: USER, connectedCircle: false });

      expect(Option.map(connections, Object.keys)).toEqual(
        Option.some(["SearchConnectorTools", "GetConnectorToolSchemas", "ExecuteConnectorTools"]),
      );
      expect(member.refresh).toHaveBeenCalledWith(USER);
      expect(workspace.refresh).not.toHaveBeenCalled();
      expect(connected.make).toHaveBeenCalledWith({
        actor: USER,
        agentKind: "circle_agent",
        conversationId: Option.none(),
        codingToolsActive: true,
        host: "agent",
        mode: "unattended",
        personalConnections: true,
        mcpConnectors: true,
      });
      expect(flags.integrations).toHaveBeenCalledWith(USER);
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("leaves MCP connectors off when the workspace doesn't have integrations", () =>
    Effect.gen(function* () {
      flags.integrations.mockReturnValue(Effect.succeed(false));

      yield* loadCircleAgentConnections({ user: USER, connectedCircle: false });

      expect(connected.make).toHaveBeenCalledWith(
        expect.objectContaining({ mcpConnectors: false }),
      );
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("uses only the workspace's connections in a Connect circle", () =>
    Effect.gen(function* () {
      const connections = yield* loadCircleAgentConnections({ user: USER, connectedCircle: true });

      expect(Option.isSome(connections)).toBe(true);
      expect(member.refresh).not.toHaveBeenCalled();
      expect(workspace.refresh).toHaveBeenCalledWith({ orgId: USER.orgId });
      expect(connected.make).toHaveBeenCalledWith(
        expect.objectContaining({ mode: "unattended", personalConnections: false }),
      );
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("continues without connections when refreshing them takes too long", () =>
    Effect.gen(function* () {
      member.refresh.mockReturnValue(Effect.never);

      const fiber = yield* Effect.fork(
        loadCircleAgentConnections({ user: USER, connectedCircle: false }),
      );

      yield* TestClock.adjust(CONNECTIONS_LOAD_TIMEOUT);

      expect(yield* Fiber.join(fiber)).toEqual(Option.none());
      expect(connected.make).not.toHaveBeenCalled();
    }).pipe(Effect.provide(ServiceStubs)),
  );
});

describe("loadUnpromptedConnections", () => {
  const WORKSPACE_READER = {
    memberId: CIRCLE_AGENT_ACTOR_ID,
    userId: CIRCLE_AGENT_ACTOR_ID,
    orgId: USER.orgId,
  };

  const GRANTS = [
    { source: "composio", key: "gmail" },
    { source: "integration", key: "github" },
    { source: "mcp", key: "connector-granola" },
  ];

  it.effect("reads only the workspace's connections, read-only, without a connection member", () =>
    Effect.gen(function* () {
      const connections = yield* loadUnpromptedConnections({
        organizationId: USER.orgId,
        connectionMemberId: Option.none(),
      });

      expect(Option.isSome(connections)).toBe(true);
      expect(workspace.refresh).toHaveBeenCalledWith({ orgId: USER.orgId });
      expect(member.refresh).not.toHaveBeenCalled();
      expect(memberIntegrations.ensureFresh).not.toHaveBeenCalled();
      expect(prisma.member).not.toHaveBeenCalled();
      expect(flags.integrations).not.toHaveBeenCalled();
      expect(connected.make).toHaveBeenCalledWith({
        actor: WORKSPACE_READER,
        agentKind: "circle_agent",
        conversationId: Option.none(),
        codingToolsActive: true,
        host: "agent",
        mode: "unattended",
        personalConnections: false,
        personalAllowlist: Option.some([]),
        readOnly: true,
        mcpConnectors: false,
      });
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("adds the connection member's opted-in connections, read-only", () =>
    Effect.gen(function* () {
      prisma.grants.mockReturnValue(Effect.succeed(GRANTS));

      const connections = yield* loadUnpromptedConnections({
        organizationId: USER.orgId,
        connectionMemberId: Option.some(USER.memberId),
      });

      expect(Option.isSome(connections)).toBe(true);
      expect(prisma.member).toHaveBeenCalledWith({
        where: { id: USER.memberId, organizationId: USER.orgId, deactivated: false },
        select: { userId: true },
      });
      expect(prisma.grants).toHaveBeenCalledWith({
        where: { memberId: USER.memberId, organizationId: USER.orgId, enabled: true },
        select: { source: true, key: true },
      });
      expect(workspace.refresh).toHaveBeenCalledWith({ orgId: USER.orgId });
      expect(memberIntegrations.ensureFresh).toHaveBeenCalledWith({
        memberId: USER.memberId,
        providers: ["Github"],
      });
      expect(member.refresh).not.toHaveBeenCalled();
      expect(flags.integrations).toHaveBeenCalledWith(USER);
      expect(connected.make).toHaveBeenCalledWith({
        actor: USER,
        agentKind: "circle_agent",
        conversationId: Option.none(),
        codingToolsActive: true,
        host: "agent",
        mode: "unattended",
        personalConnections: true,
        personalAllowlist: Option.some(GRANTS),
        readOnly: true,
        mcpConnectors: true,
      });
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("keeps to workspace connections when the member opted nothing in", () =>
    Effect.gen(function* () {
      yield* loadUnpromptedConnections({
        organizationId: USER.orgId,
        connectionMemberId: Option.some(USER.memberId),
      });

      expect(memberIntegrations.ensureFresh).not.toHaveBeenCalled();
      expect(workspace.refresh).toHaveBeenCalledWith({ orgId: USER.orgId });
      expect(connected.make).toHaveBeenCalledWith(
        expect.objectContaining({
          actor: USER,
          personalConnections: true,
          personalAllowlist: Option.some([]),
          readOnly: true,
        }),
      );
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("reads as the workspace when the connection member is gone", () =>
    Effect.gen(function* () {
      prisma.member.mockReturnValue(Effect.succeed(null));
      prisma.grants.mockReturnValue(Effect.succeed(GRANTS));

      yield* loadUnpromptedConnections({
        organizationId: USER.orgId,
        connectionMemberId: Option.some(USER.memberId),
      });

      expect(memberIntegrations.ensureFresh).not.toHaveBeenCalled();
      expect(flags.integrations).not.toHaveBeenCalled();
      expect(connected.make).toHaveBeenCalledWith(
        expect.objectContaining({
          actor: WORKSPACE_READER,
          personalConnections: false,
          personalAllowlist: Option.some([]),
          readOnly: true,
          mcpConnectors: false,
        }),
      );
    }).pipe(Effect.provide(ServiceStubs)),
  );

  it.effect("continues without connections when refreshing them takes too long", () =>
    Effect.gen(function* () {
      workspace.refresh.mockReturnValue(Effect.never);

      const fiber = yield* Effect.fork(
        loadUnpromptedConnections({
          organizationId: USER.orgId,
          connectionMemberId: Option.some(USER.memberId),
        }),
      );

      yield* TestClock.adjust(CONNECTIONS_LOAD_TIMEOUT);

      expect(yield* Fiber.join(fiber)).toEqual(Option.none());
      expect(connected.make).not.toHaveBeenCalled();
    }).pipe(Effect.provide(ServiceStubs)),
  );
});
