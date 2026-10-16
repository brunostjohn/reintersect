import type { McpConnectorRow } from "#services/mcp/client/connector";
import type { McpSnapshotTool } from "#services/mcp/client/schemas";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option } from "effect";

export const FIXTURE_ORGANIZATION_ID = "org_fixture";

export const fixtureConnectorRow = (
  overrides: Partial<McpConnectorRow> & Pick<McpConnectorRow, "id" | "url">,
): McpConnectorRow => ({
  organizationId: FIXTURE_ORGANIZATION_ID,
  appId: null,
  slug: "fixture",
  name: "Fixture",
  era: "Modern",
  discoverResult: null,
  status: "Active",
  registrationMode: "Cimd",
  allowlist: [],
  toolSnapshot: [],
  toolSnapshotAt: null,
  updatedAt: new Date(0),
  ...overrides,
});

export const fixtureSnapshotTool = (
  overrides: Partial<McpSnapshotTool> & Pick<McpSnapshotTool, "name">,
): McpSnapshotTool => ({
  inputSchema: { type: "object", properties: {} },
  annotations: {},
  consented: null,
  approval: "default",
  ...overrides,
});

export interface FixtureSigningInstall {
  readonly id: string;
  readonly appId: string;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<string>;
}

interface SigningInstallWhere {
  readonly appId: string;
  readonly organizationId: string;
}

export const mcpClientPrismaLayer = (
  rows: ReadonlyArray<McpConnectorRow>,
  installs: ReadonlyArray<FixtureSigningInstall> = [],
) =>
  Layer.succeed(PrismaService, {
    mcpConnector: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.sync(() =>
          Array.findFirst(rows, ({ id }) => id === where.id).pipe(Option.getOrNull),
        ),
    },
    appInstall: {
      findFirst: ({ where }: { where: SigningInstallWhere }) =>
        Effect.sync(() =>
          Array.findFirst(
            installs,
            ({ appId, organizationId }) =>
              appId === where.appId && organizationId === where.organizationId,
          ).pipe(
            Option.map(({ id, scopes }) => ({ id, scopes: [...scopes] })),
            Option.getOrNull,
          ),
        ),
    },
  } as unknown as PrismaService);
