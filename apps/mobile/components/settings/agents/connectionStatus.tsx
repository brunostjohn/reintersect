import type { Connection, ConnectionStatus } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Pressable } from "react-native";

export type ToolkitConnectionState = "connected" | "pending" | "needsReconnect";

export const connectionStatusLabel = (status: ConnectionStatus) =>
  Match.value(status).pipe(
    Match.when("ACTIVE", () => m.common_status_connected()),
    Match.when("INITIALIZING", () => m.common_status_connecting()),
    Match.when("INITIATED", () => m.common_status_waiting_for_approval()),
    Match.when("FAILED", () => m.connections_status_failed()),
    Match.when("EXPIRED", () => m.common_status_expired()),
    Match.when("REVOKED", () => m.common_status_revoked()),
    Match.when("INACTIVE", () => m.connections_status_disabled()),
    Match.exhaustive,
  );

export const needsReconnect = (status: ConnectionStatus) =>
  status === "EXPIRED" || status === "FAILED" || status === "REVOKED";

const stateOf = (status: ConnectionStatus): ToolkitConnectionState => {
  if (status === "ACTIVE") return "connected";
  if (needsReconnect(status)) return "needsReconnect";
  return "pending";
};

const STATE_RANK: Record<ToolkitConnectionState, number> = {
  connected: 2,
  needsReconnect: 0,
  pending: 1,
};

export const toolkitConnectionStates = (
  connections: readonly Connection[],
  connectedSlugs: readonly string[],
) =>
  [
    ...connections.map(
      (connection) => [connection.toolkitSlug, stateOf(connection.status)] as const,
    ),
    ...connectedSlugs.map((slug) => [slug, "connected"] as const),
  ].reduce<ReadonlyMap<string, ToolkitConnectionState>>((states, [slug, state]) => {
    const current = states.get(slug);
    return current !== undefined && STATE_RANK[current] >= STATE_RANK[state]
      ? states
      : new Map(states).set(slug, state);
  }, new Map());

interface NeedsReconnectionPillProps {
  label?: string;
  disabled?: boolean;
  onPress?: () => void;
}

export const NeedsReconnectionPill = ({ label, disabled, onPress }: NeedsReconnectionPillProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled || onPress === undefined}
    hitSlop={8}
    accessibilityRole={onPress === undefined ? undefined : "button"}
    accessibilityLabel={label}
    className="shrink-0 overflow-hidden rounded-full bg-amber-500/10 px-1.5 py-0.5 active:opacity-60 dark:bg-amber-400/15"
  >
    <Text className="font-medium text-[11px] text-amber-700 leading-4 dark:text-amber-300">
      {m.common_status_needs_reconnection()}
    </Text>
  </Pressable>
);
