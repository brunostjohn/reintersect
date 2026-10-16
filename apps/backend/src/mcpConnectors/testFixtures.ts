import type { McpAuthorizationInspection } from "@reintersect/effect/services";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { McpConnect, McpOAuthDiscoveryError } from "@reintersect/effect/services";
import { Effect, Layer, Option, Record } from "effect";

export const LINEAR_MCP_URL = "https://mcp.linear.example/mcp";

export const STATIC_MCP_URL = "https://mcp.static.example/mcp";

export const APP_MCP_URL = "https://acme.example.com/mcp";

export const MOVED_APP_MCP_URL = "https://acme.example.com/v2/mcp";

const MCP_TEST_INSPECTIONS: Readonly<Record<string, McpAuthorizationInspection>> = {
  [LINEAR_MCP_URL]: {
    issuer: "https://linear.example",
    resource: LINEAR_MCP_URL,
    scopesSupported: ["read", "write"],
    registrationMode: Option.some("Cimd"),
  },
  [STATIC_MCP_URL]: {
    issuer: "https://static.example",
    resource: STATIC_MCP_URL,
    scopesSupported: [],
    registrationMode: Option.none(),
  },
  [APP_MCP_URL]: {
    issuer: "https://auth.acme.example.com",
    resource: APP_MCP_URL,
    scopesSupported: ["deploys"],
    registrationMode: Option.some("Dcr"),
  },
  [MOVED_APP_MCP_URL]: {
    issuer: "https://auth.acme.example.com",
    resource: MOVED_APP_MCP_URL,
    scopesSupported: ["deploys", "logs"],
    registrationMode: Option.some("Cimd"),
  },
};

export const McpConnectTestLayer = Layer.succeed(McpConnect, {
  inspectAuthorization: (url: string) =>
    Option.match(Record.get(MCP_TEST_INSPECTIONS, url), {
      onNone: () =>
        Effect.fail(new McpOAuthDiscoveryError({ reason: "ProtectedResourceMetadataMissing" })),
      onSome: Effect.succeed,
    }),
  sealStaticClientSecret: ({ connectorId }: { readonly connectorId: string }) =>
    Effect.succeed(`sealed:${connectorId}`),
} as unknown as McpConnect);

interface SeedAppMcpConnectorOptions {
  readonly appId: string;
  readonly organizationId: string;
}

export const seedAppMcpConnector = Effect.fn("test.seedAppMcpConnector")(function* ({
  appId,
  organizationId,
}: SeedAppMcpConnectorOptions) {
  const db = yield* PrismaService;

  return yield* db.mcpConnector.create({
    data: {
      organizationId,
      appId,
      slug: "acme-deploys",
      name: "Acme Deploys",
      url: APP_MCP_URL,
      resource: APP_MCP_URL,
      registrationMode: "Dcr",
      connections: {
        create: { memberId: BRUNO_MEMBER_ID, secret: { create: { credentialEnvelope: "{}" } } },
      },
    },
    select: { id: true },
  });
});
