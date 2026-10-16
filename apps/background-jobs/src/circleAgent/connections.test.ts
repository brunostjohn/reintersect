import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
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
import { CONNECTIONS_LOAD_TIMEOUT, loadCircleAgentConnections } from "./connections";

const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

const member = vi.hoisted(() => ({ refresh: vi.fn() }));

const workspace = vi.hoisted(() => ({ refresh: vi.fn() }));

const connected = vi.hoisted(() => ({ make: vi.fn() }));

const flags = vi.hoisted(() => ({ integrations: vi.fn() }));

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
  Layer.succeed(Integrations, {} as never),
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(McpAppClients, {} as never),
  Layer.succeed(MeilisearchService, {} as never),
  Layer.succeed(PosthogService, {} as never),
  Layer.succeed(PrismaService, {} as never),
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
  member.refresh.mockReturnValue(Effect.void);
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
