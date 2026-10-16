import type { ConnectorExecuteItemStatus } from "@reintersect/database/agentTranscript";
import type { PartActivity, PartActivityIcon } from "./activity";
import type { ToolProvider } from "./multiExecuteActivity";
import type { ConnectorItemView } from "./types";
import type { WebSearchCall } from "./webSearchSources";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { presentToolkit } from "$lib/components/connections/providerPresentation";
import { ALERT_ICON, APPROVAL_ICON, BAN_ICON, CLOCK_ICON } from "./activity";
import { connectorToolTitle } from "./connectorItems";
import { getWebSearchActivity, presentToolProvider, providerIconOf } from "./multiExecuteActivity";
import { ongoingLabel } from "./sentence";

export interface ConnectorItemActivityOptions {
  readonly item: ConnectorItemView;
  readonly provider: ToolProvider | undefined;
  readonly call: WebSearchCall | undefined;
}

const WEB_SEARCH_STATES: Readonly<Record<ConnectorExecuteItemStatus, string>> = {
  queued: "input-available",
  running: "input-available",
  "approval-requested": "input-available",
  "input-requested": "input-available",
  "connection-required": "output-error",
  succeeded: "output-available",
  failed: "output-error",
  "timed-out": "output-error",
  denied: "output-denied",
  expired: "output-denied",
};

const sentenceStart = (value: string) => `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

const itemIcon = (
  item: ConnectorItemView,
  provider: ToolProvider | undefined,
): PartActivityIcon => {
  if (provider !== undefined) return providerIconOf(presentToolProvider(provider));
  if (item.source === "mcp") return { type: "connector", name: item.connector?.name ?? "" };

  return { type: "tools" };
};

export const getConnectorItemActivity = ({
  item,
  provider,
  call,
}: ConnectorItemActivityOptions): PartActivity => {
  if (call !== undefined) {
    return getWebSearchActivity({ state: WEB_SEARCH_STATES[item.status], call });
  }

  const icon = itemIcon(item, provider);
  const appName =
    (item.toolkitName === undefined
      ? undefined
      : presentToolkit({ slug: item.toolkit ?? "", name: item.toolkitName }).name) ??
    (provider === undefined ? undefined : presentToolProvider(provider).name) ??
    item.connector?.name ??
    m.common_labels_an_app();
  const toolTitle =
    item.approval?.summary.toolTitle ??
    connectorToolTitle({
      toolSlug: item.toolSlug,
      toolkit: provider?.toolkitSlug ?? item.toolkit,
      toolName: provider?.toolName,
    });
  const names = { toolTitle, appName };

  return Match.value(item.status).pipe(
    Match.when("queued", () => ({
      icon,
      label: ongoingLabel(m.agents_activity_connector_item_queued(names)),
    })),
    Match.when("running", () => ({
      icon,
      label: ongoingLabel(m.agents_activity_connector_item_running(names)),
    })),
    Match.when("approval-requested", () => ({
      icon: APPROVAL_ICON,
      label: m.agent_approvals_activity_waiting({ toolTitle }),
    })),
    Match.when("input-requested", () => ({
      icon: APPROVAL_ICON,
      label: m.agent_approvals_activity_mcp_waiting_input({ connectorName: appName }),
    })),
    Match.when("connection-required", () => ({
      icon,
      label:
        item.connection?.requiredScope === undefined
          ? m.agent_approvals_activity_mcp_needs_connection({ connectorName: appName })
          : m.agent_approvals_activity_mcp_needs_access({ connectorName: appName }),
    })),
    Match.when("succeeded", () => ({ icon, label: m.agents_activity_connector_item_used(names) })),
    Match.when("failed", () => ({
      icon: ALERT_ICON,
      label: m.agents_activity_connector_item_failed(names),
    })),
    Match.when("timed-out", () => ({
      icon: ALERT_ICON,
      label: m.agents_activity_connector_item_timed_out(names),
    })),
    Match.when("denied", () => ({
      icon: BAN_ICON,
      label: m.agent_approvals_activity_denied({ toolTitle: sentenceStart(toolTitle) }),
    })),
    Match.when("expired", () => ({
      icon: CLOCK_ICON,
      label: m.agent_approvals_activity_expired({ toolTitle: sentenceStart(toolTitle) }),
    })),
    Match.exhaustive,
  );
};
