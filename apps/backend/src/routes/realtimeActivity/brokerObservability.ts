import type { ConnectionState } from "./connections";
import { Duration } from "effect";

/** Low-frequency broker health log for Axiom dashboards/alerts. */
export const HOT_SCOPE_WATCHERS_WARNING = 20;
export const SLOW_FLUSH_WARNING = Duration.millis(250);
export const SLOW_SELF_HEAL_WARNING = Duration.millis(500);

interface BrokerStatsSource {
  readonly orgId: string;
  readonly connections: ReadonlySet<ConnectionState>;
  readonly connectionsByScopeKey: ReadonlyMap<string, ReadonlySet<ConnectionState>>;
  readonly pendingScopeKeys: ReadonlySet<string>;
}

export const scopeKind = (scopeKey: string) => {
  if (scopeKey.endsWith(":viewing")) return "viewing";
  if (scopeKey.includes(":comment:")) return "replyTyping";
  if (scopeKey.startsWith("messages:dm:")) return "messageTyping";
  if (scopeKey.startsWith("agentConversation:")) return "agentConversationTyping";
  if (scopeKey.endsWith(":typing")) return "postTyping";
  return "unknown";
};

export const indexedWatcherCount = (org: BrokerStatsSource) => {
  let count = 0;
  for (const connections of org.connectionsByScopeKey.values()) count += connections.size;
  return count;
};

export const maxWatchersPerScope = (org: BrokerStatsSource) => {
  let max = 0;
  for (const connections of org.connectionsByScopeKey.values()) {
    if (connections.size > max) max = connections.size;
  }
  return max;
};
