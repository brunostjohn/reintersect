import type { AgentCodingSessionHost } from "@reintersect/database/browser";
import type { McpClientId } from "$lib/components/ui/settings/parts/mcp/types";
import { m } from "@reintersect/copy/messages";

export const HOUR_MS = 60 * 60 * 1000;

export interface CodingSessionRowData {
  readonly id: string;
  readonly host: AgentCodingSessionHost;
  readonly repositoryFullName: string | null;
  readonly branch: string | null;
  readonly lastEventAt: number;
}

export const HOST_LABELS: Record<AgentCodingSessionHost, string> = {
  // i18n-ignore: product name
  claudeCode: "Claude Code",
  cursor: "Cursor",
  codex: "Codex",
  opencode: "OpenCode",
  other: m.settings_agents_coding_host_other(),
};

export const HOST_CLIENTS: Record<AgentCodingSessionHost, McpClientId | undefined> = {
  claudeCode: "claude-code",
  cursor: "cursor",
  codex: "codex",
  opencode: "opencode",
  other: undefined,
};
