import type { McpConnection } from "@reintersect/backend/schema";
import type { McpConnectionRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { httpsLogoUrl, resolveClientId } from "./clientIcon";

interface ConnectionSubtitleOptions {
  readonly connectedLabel: string;
  readonly lastUsedLabel: string | null;
}

const nonEmpty = (value: string | null) =>
  Option.fromNullable(value).pipe(
    Option.map((raw) => raw.trim()),
    Option.filter((raw) => raw.length > 0),
    Option.getOrNull,
  );

export const toMcpConnectionRow = (connection: McpConnection): McpConnectionRow => ({
  clientId: connection.clientId,
  name: connection.name,
  client: resolveClientId(connection.name, connection.clientName),
  logo: httpsLogoUrl(connection.icon),
  version: nonEmpty(connection.clientVersion),
  connectedAt: connection.connectedAt,
  lastUsedAt: connection.lastUsedAt,
  needsReconnect: connection.status === "expired",
});

export const connectionSubtitle = ({ connectedLabel, lastUsedLabel }: ConnectionSubtitleOptions) =>
  lastUsedLabel === null
    ? m.common_status_connected_at({ time: connectedLabel })
    : m.settings_user_mcp_connection_last_used({ time: lastUsedLabel });
