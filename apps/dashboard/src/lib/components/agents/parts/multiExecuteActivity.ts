import type { PartByType } from "$lib/components/agents/parts/types";
import type { PartActivity, PartActivityIcon } from "./activity";
import type { WebSearchCall } from "./webSearchSources";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { presentToolkit } from "$lib/components/connections/providerPresentation";
import { phraseSegment, textSegment } from "./codingLabels";
import { ELLIPSIS, ongoingLabel } from "./sentence";

export interface ToolProvider {
  toolkitSlug: string;
  name: string;
}

export interface PresentedToolProvider extends ToolProvider {
  kind: "connectedApp" | "webSearch";
}

export interface ToolMetadataEntry {
  toolSlug: string;
  metadata?: ToolProvider;
}

interface MultiExecuteActivityOptions {
  state: string;
  totalCalls: number;
  providers: ToolProvider[];
  metadataReady: boolean;
}

interface WebSearchActivityOptions {
  state: string;
  call: WebSearchCall;
}

interface ConnectedAppsActivityOptions {
  state: string;
  totalCalls: number;
  providers: PresentedToolProvider[];
}

export interface ToolUsage {
  providers: PresentedToolProvider[];
  connectedAppProviders: PresentedToolProvider[];
  connectedAppCalls: number;
  webSearchCalls: number;
  webSearchFirst: boolean;
}

export const presentToolProvider = (provider: ToolProvider): PresentedToolProvider => {
  const presentation = presentToolkit({ slug: provider.toolkitSlug, name: provider.name });

  return { ...provider, ...presentation };
};

const providerIcon = (provider?: PresentedToolProvider): PartActivityIcon => {
  if (provider?.kind === "webSearch") return { type: "search" };
  if (provider !== undefined) {
    return { type: "toolkit", name: provider.name, toolkitSlug: provider.toolkitSlug };
  }

  return { type: "tools" };
};

const readLabel = (call: WebSearchCall) => {
  const [first] = call.sources;

  if (call.sources.length === 1 && first) {
    return m.agents_activity_web_read_host({ hostname: first.hostname });
  }
  if (call.sources.length === 0) return m.agents_activity_web_read_page();

  return m.agents_activity_web_read_pages({ count: call.sources.length });
};

export const getWebSearchActivity = ({ state, call }: WebSearchActivityOptions): PartActivity => {
  const fetched = call.query === undefined;
  const icon = fetched ? ({ type: "bookOpen" } as const) : ({ type: "search" } as const);

  if (state === "output-error") {
    return {
      icon,
      label: fetched ? m.agents_activity_web_read_failed() : m.agents_activity_web_search_failed(),
    };
  }
  if (state === "output-denied") {
    return {
      icon,
      label: fetched
        ? m.agents_activity_web_read_declined()
        : m.agents_activity_web_search_declined(),
    };
  }

  const settled = state === "output-available";

  if (call.query === undefined) {
    return {
      icon,
      label: settled ? readLabel(call) : ongoingLabel(m.agents_activity_web_reading_page()),
    };
  }

  const labelParts = [
    textSegment(
      settled
        ? m.agents_activity_web_searched_for_lead()
        : m.agents_activity_web_searching_for_lead(),
    ),
    phraseSegment(call.query),
    textSegment(settled ? "." : ELLIPSIS),
  ];

  return { icon, label: labelParts.map(({ text }) => text).join(""), labelParts };
};

const providerActivity = (
  state: string,
  totalCalls: number,
  providers: PresentedToolProvider[],
  icon: PartActivityIcon,
): PartActivity => {
  const providerNames = formatProviderNames(providers);

  if (state !== "output-available") {
    return {
      icon,
      label:
        providers.length === 1
          ? ongoingLabel(m.agents_activity_apps_using({ providerNames }))
          : ongoingLabel(m.agents_activity_apps_using_across({ providerNames, totalCalls })),
    };
  }
  if (providers.length === 1) {
    return {
      icon,
      label:
        totalCalls === 1
          ? m.agents_activity_apps_used_once({ providerNames })
          : m.agents_activity_apps_used_times({ providerNames, totalCalls }),
    };
  }

  return { icon, label: m.agents_activity_apps_used_across({ providerNames, totalCalls }) };
};

export const getMultiExecuteToolSlugs = (part: PartByType<"tool-ExecuteConnectorTools">) =>
  pipe(
    part.state === "input-streaming" ? [] : (part.input?.tools ?? []),
    Array.filterMap((tool) => Option.fromNullable(tool?.tool_slug)),
  );

export const formatNameList = (names: string[]) => {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) {
    return m.agents_activity_name_list_pair({ first: names[0] ?? "", second: names[1] ?? "" });
  }

  return m.agents_activity_name_list_many({
    leading: names.slice(0, -1).join(", "),
    last: names.at(-1) ?? "",
  });
};

export const formatProviderNames = (providers: ToolProvider[]) =>
  formatNameList(providers.map(({ name }) => name));

const usedProviderNames = (providers: ToolProvider[]) =>
  providers.length === 0
    ? m.agents_activity_apps_the_connected_apps()
    : formatProviderNames(providers);

export const getToolProviders = (entries: ToolMetadataEntry[]) => {
  const seen = new Set<string>();
  const providers: PresentedToolProvider[] = [];

  for (const { metadata } of entries) {
    if (!metadata || seen.has(metadata.toolkitSlug)) continue;

    seen.add(metadata.toolkitSlug);
    providers.push(presentToolProvider(metadata));
  }

  return providers;
};

export const getToolUsage = (entries: ToolMetadataEntry[]): ToolUsage => {
  const presentedEntries = entries.flatMap(({ metadata }) =>
    metadata === undefined ? [] : [presentToolProvider(metadata)],
  );
  const providers = getToolProviders(entries);
  const firstKind = presentedEntries[0]?.kind;

  return {
    providers,
    connectedAppProviders: providers.filter(({ kind }) => kind === "connectedApp"),
    connectedAppCalls: presentedEntries.filter(({ kind }) => kind === "connectedApp").length,
    webSearchCalls: presentedEntries.filter(({ kind }) => kind === "webSearch").length,
    webSearchFirst: firstKind === "webSearch",
  };
};

export type MultiExecuteRow =
  | { kind: "webSearch"; call: WebSearchCall }
  | { kind: "connectedApps" }
  | { kind: "combined" };

interface MultiExecuteRowsOptions {
  calls: readonly WebSearchCall[];
  usage: ToolUsage;
  metadataReady: boolean;
}

export const getMultiExecuteRows = ({
  calls,
  usage,
  metadataReady,
}: MultiExecuteRowsOptions): MultiExecuteRow[] => {
  if (!metadataReady || (calls.length === 0 && usage.connectedAppCalls === 0)) {
    return [{ kind: "combined" }];
  }

  const searchRows = calls.map((call): MultiExecuteRow => ({ kind: "webSearch", call }));

  if (usage.connectedAppCalls === 0) return searchRows;
  if (searchRows.length === 0) return [{ kind: "connectedApps" }];

  return usage.webSearchFirst
    ? [...searchRows, { kind: "connectedApps" }]
    : [{ kind: "connectedApps" }, ...searchRows];
};

export const getConnectedAppsActivity = ({
  state,
  totalCalls,
  providers,
}: ConnectedAppsActivityOptions): PartActivity => {
  const icon = providerIcon(providers.length === 1 ? providers[0] : undefined);
  const names = usedProviderNames(providers);

  if (state === "output-error") return { icon, label: m.agents_activity_apps_failed({ names }) };
  if (state === "output-denied") return { icon, label: m.agents_activity_apps_declined({ names }) };

  return providerActivity(state, totalCalls, providers, icon);
};

const countedWebSearchLabel = (state: string, totalCalls: number) => {
  if (state !== "output-available") return ongoingLabel(m.agents_activity_web_searching());

  return totalCalls === 1
    ? m.agents_activity_web_searched_once()
    : m.agents_activity_web_searched_times({ totalCalls });
};

export const getMultiExecuteActivity = ({
  state,
  totalCalls,
  providers,
  metadataReady,
}: MultiExecuteActivityOptions): PartActivity => {
  const presentedProviders = providers.map(presentToolProvider);
  const oneProvider =
    metadataReady && presentedProviders.length === 1 ? presentedProviders[0] : undefined;
  const icon = providerIcon(oneProvider);

  if (oneProvider?.kind === "webSearch") {
    if (state === "output-error") return { icon, label: m.agents_activity_web_search_failed() };
    if (state === "output-denied") return { icon, label: m.agents_activity_web_search_declined() };

    return { icon, label: countedWebSearchLabel(state, totalCalls) };
  }

  const names = usedProviderNames(presentedProviders);

  if (state === "output-error") return { icon, label: m.agents_activity_apps_failed({ names }) };
  if (state === "output-denied") return { icon, label: m.agents_activity_apps_declined({ names }) };

  if (!metadataReady || presentedProviders.length === 0) {
    if (state !== "output-available") {
      return { icon, label: ongoingLabel(m.agents_activity_apps_using_connected_apps()) };
    }

    return { icon, label: m.agents_activity_apps_used_connected_apps() };
  }

  return providerActivity(state, totalCalls, presentedProviders, icon);
};
