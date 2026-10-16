import type { Prisma } from "@reintersect/database";
import type { McpConnectorSnapshot, McpConnectorSummary } from "./schemas";
import {
  decodeToolSnapshot,
  MCP_CONNECTOR_SELECT,
  toolPolicyOf,
} from "@reintersect/effect/services";
import { Array } from "effect";

export const CONNECTOR_ROW_SELECT = {
  ...MCP_CONNECTOR_SELECT,
  scopesSupported: true,
  createdAt: true,
} as const;

export type McpConnectorAdminRow = Prisma.McpConnectorGetPayload<{
  select: typeof CONNECTOR_ROW_SELECT;
}>;

const STATUS_TO_WIRE = {
  Active: "active",
  AwaitingReconsent: "awaiting-reconsent",
  Disabled: "disabled",
} as const;

const REGISTRATION_TO_WIRE = {
  Static: "static",
  Cimd: "cimd",
  Dcr: "dcr",
  ReintersectAuth: "reintersect-auth",
} as const;

const ERA_TO_WIRE = { Modern: "modern", Legacy: "legacy" } as const;

export const connectorSummaryOf = (row: McpConnectorAdminRow): McpConnectorSummary => ({
  id: row.id,
  name: row.name,
  slug: row.slug,
  url: row.url,
  appId: row.appId,
  status: STATUS_TO_WIRE[row.status],
  registrationMode: REGISTRATION_TO_WIRE[row.registrationMode],
  scopesSupported: row.scopesSupported,
  toolSnapshotAt: row.toolSnapshotAt,
  createdAt: row.createdAt,
});

export const connectorSnapshotOf = (row: McpConnectorAdminRow): McpConnectorSnapshot => ({
  connector: connectorSummaryOf(row),
  era: ERA_TO_WIRE[row.era],
  tools: Array.map(decodeToolSnapshot(row.toolSnapshot), (tool) => {
    const policy = toolPolicyOf(row, tool);

    return {
      name: tool.name,
      title: tool.title ?? null,
      description: tool.description ?? null,
      readOnly: policy.readOnly,
      destructive: policy.destructive,
      idempotent: policy.idempotent,
      openWorld: policy.openWorld,
      allowed: policy.allowed,
      approval: policy.approval,
      requiresApproval: policy.requiresApproval,
      reconsent: policy.reconsent,
    };
  }),
});
