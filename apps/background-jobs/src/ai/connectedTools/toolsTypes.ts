import type {
  ConnectedToolsMode,
  McpToolAgentKind,
  PersonalAllowlist,
} from "@reintersect/effect/services";
import type { Option } from "effect";
import type { IntegrationTurnUser } from "#ai/tools/integrations/types";

export interface ConnectedToolsAudience {
  readonly mode: ConnectedToolsMode;
  readonly personalConnections: boolean;
  readonly readOnly?: boolean;
}

export type ConnectedToolsHost = "agent" | "harness";

export interface ConnectedToolsTurn extends ConnectedToolsAudience {
  readonly actor: IntegrationTurnUser;
  readonly agentKind: McpToolAgentKind;
  readonly conversationId: Option.Option<string>;
  readonly codingToolsActive: boolean;
  readonly host: ConnectedToolsHost;
  readonly mcpConnectors: boolean;
  readonly personalAllowlist?: PersonalAllowlist;
}
