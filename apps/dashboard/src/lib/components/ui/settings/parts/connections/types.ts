import type { Connection } from "@reintersect/backend/schema";

export interface MyMcpConnectionRow extends Connection {
  readonly mcpConnectorId: string;
  readonly appId: string | null;
  readonly iconAssetId: string | null;
  readonly host: string;
  readonly reconnectable: boolean;
}
