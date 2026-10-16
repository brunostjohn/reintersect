import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type {
  ConnectorActivityIcon,
  ConnectorItem,
  ConnectorItemActivity,
  ConnectorProvider,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option, String } from "effect";
import { ELLIPSIS, lowerFirst, ongoingLabel, phraseSegment, textSegment } from "./activityLabels";

const TOOLKIT_SLUG_PREFIX = /^[A-Z0-9]+_/u;

const SEPARATORS = /[_-]+/gu;

interface ConnectorItemActivityOptions {
  readonly item: ConnectorItem;
  readonly provider: ConnectorProvider | undefined;
  readonly sources: readonly WebSearchSource[];
}

const sentenceStart = (value: string) => `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

const plain = (icon: ConnectorActivityIcon, label: string, failed = false) => ({
  icon,
  label,
  failed,
});

const connectorToolTitle = (item: ConnectorItem, provider: ConnectorProvider | undefined) => {
  const approved = item.approval?.summary.toolTitle;
  const named = provider?.toolName ?? item.toolName;

  if (approved !== undefined && String.isNonEmpty(approved.trim())) return approved;
  if (named !== undefined && String.isNonEmpty(named.trim())) return lowerFirst(named.trim());

  const slug = item.toolSlug ?? "";
  const toolkit = provider?.toolkitSlug ?? item.toolkit;
  const prefix = toolkit === undefined ? "" : `${toolkit.toUpperCase()}_`;
  const bare =
    prefix !== "" && slug.startsWith(prefix)
      ? slug.slice(prefix.length)
      : slug.replace(TOOLKIT_SLUG_PREFIX, "");
  const title = bare.toLowerCase().replace(SEPARATORS, " ").trim();

  return String.isNonEmpty(title) ? title : m.agents_activity_tool_search_a_tool();
};

export const connectorAppName = (item: ConnectorItem, provider: ConnectorProvider | undefined) =>
  item.toolkitName ??
  provider?.name ??
  item.connector?.name ??
  item.input?.connectorName ??
  item.approval?.summary.appName ??
  m.common_labels_an_app();

const readLabel = (sources: readonly WebSearchSource[]) => {
  const [first] = sources;

  if (sources.length === 1 && first !== undefined)
    return m.agents_activity_web_read_host({ hostname: first.hostname });
  if (sources.length === 0) return m.agents_activity_web_read_page();

  return m.agents_activity_web_read_pages({ count: sources.length });
};

const queriedActivity = (query: string, settled: boolean): ConnectorItemActivity => {
  const parts = [
    textSegment(
      settled
        ? m.agents_activity_web_searched_for_lead()
        : m.agents_activity_web_searching_for_lead(),
    ),
    phraseSegment(query),
    textSegment(settled ? "." : ELLIPSIS),
  ];

  return { icon: "search", label: parts.map(({ text }) => text).join(""), parts, failed: false };
};

const webSearchActivity = (item: ConnectorItem, sources: readonly WebSearchSource[]) => {
  const query = Option.getOrUndefined(
    Option.filter(Option.fromNullable(item.query?.trim()), String.isNonEmpty),
  );
  const reading = query === undefined;
  const icon = reading ? "read" : "search";

  return Match.value(item.status).pipe(
    Match.whenOr("failed", "timed-out", "connection-required", () =>
      plain(
        icon,
        reading ? m.agents_activity_web_read_failed() : m.agents_activity_web_search_failed(),
        true,
      ),
    ),
    Match.whenOr("denied", "expired", () =>
      plain(
        "ban",
        reading ? m.agents_activity_web_read_declined() : m.agents_activity_web_search_declined(),
      ),
    ),
    Match.orElse((status) => {
      const settled = status === "succeeded";

      if (query !== undefined) return queriedActivity(query, settled);

      return plain(
        icon,
        settled ? readLabel(sources) : ongoingLabel(m.agents_activity_web_reading_page()),
      );
    }),
  );
};

const appActivity = (item: ConnectorItem, provider: ConnectorProvider | undefined) => {
  const toolTitle = connectorToolTitle(item, provider);
  const appName = connectorAppName(item, provider);
  const names = { toolTitle, appName };

  return Match.value(item.status).pipe(
    Match.when("queued", () =>
      plain("provider", ongoingLabel(m.agents_activity_connector_item_queued(names))),
    ),
    Match.when("running", () =>
      plain("provider", ongoingLabel(m.agents_activity_connector_item_running(names))),
    ),
    Match.when("approval-requested", () =>
      plain("approval", m.agent_approvals_activity_waiting({ toolTitle })),
    ),
    Match.when("input-requested", () =>
      plain("input", m.agent_approvals_activity_mcp_waiting_input({ connectorName: appName })),
    ),
    Match.when("connection-required", () =>
      plain(
        "provider",
        item.connection?.requiredScope === undefined
          ? m.agent_approvals_activity_mcp_needs_connection({ connectorName: appName })
          : m.agent_approvals_activity_mcp_needs_access({ connectorName: appName }),
      ),
    ),
    Match.when("succeeded", () => plain("provider", m.agents_activity_connector_item_used(names))),
    Match.when("failed", () =>
      plain("alert", m.agents_activity_connector_item_failed(names), true),
    ),
    Match.when("timed-out", () =>
      plain("alert", m.agents_activity_connector_item_timed_out(names), true),
    ),
    Match.when("denied", () =>
      plain("ban", m.agent_approvals_activity_denied({ toolTitle: sentenceStart(toolTitle) })),
    ),
    Match.when("expired", () =>
      plain("clock", m.agent_approvals_activity_expired({ toolTitle: sentenceStart(toolTitle) })),
    ),
    Match.exhaustive,
  );
};

export const connectorItemActivity = ({
  item,
  provider,
  sources,
}: ConnectorItemActivityOptions): ConnectorItemActivity =>
  provider?.webSearch === true ? webSearchActivity(item, sources) : appActivity(item, provider);
