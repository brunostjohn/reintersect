import type { PartByType } from "$lib/components/agents/parts/types";
import type { PartActivity, PartActivityIcon } from "./activity";
import { Array, Option, pipe } from "effect";

export interface ToolProvider {
  toolkitSlug: string;
  name: string;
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

export const getMultiExecuteToolSlugs = (part: PartByType<"tool-COMPOSIO_MULTI_EXECUTE_TOOL">) =>
  pipe(
    part.state === "input-streaming" ? [] : (part.input?.tools ?? []),
    Array.filterMap((tool) => Option.fromNullable(tool?.tool_slug)),
  );

export const formatNameList = (names: string[]) => {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;

  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
};

export const formatProviderNames = (providers: ToolProvider[]) =>
  formatNameList(providers.map(({ name }) => name));

export const getToolProviders = (entries: ToolMetadataEntry[]) => {
  const seen = new Set<string>();
  const providers: ToolProvider[] = [];

  for (const { metadata } of entries) {
    if (!metadata || seen.has(metadata.toolkitSlug)) continue;

    seen.add(metadata.toolkitSlug);
    providers.push(metadata);
  }

  return providers;
};

export const getMultiExecuteActivity = ({
  state,
  totalCalls,
  providers,
  metadataReady,
}: MultiExecuteActivityOptions): PartActivity => {
  const oneProvider = metadataReady && providers.length === 1 ? providers[0] : undefined;
  const icon: PartActivityIcon = oneProvider
    ? { type: "toolkit", name: oneProvider.name, toolkitSlug: oneProvider.toolkitSlug }
    : { type: "tools" };

  if (state === "output-error") return { icon, label: "Tool use failed." };
  if (state === "output-denied") return { icon, label: "Tool use declined." };

  if (!metadataReady || providers.length === 0) {
    if (state !== "output-available") return { icon, label: "Using tools..." };

    return { icon, label: "Used tools." };
  }

  const providerNames = formatProviderNames(providers);

  if (state !== "output-available") {
    return {
      icon,
      label:
        providers.length === 1
          ? `Using ${providerNames}...`
          : `Using ${providerNames} across ${totalCalls} tool calls...`,
    };
  }

  if (providers.length === 1) {
    return {
      icon,
      label:
        totalCalls === 1 ? `Used ${providerNames}.` : `Used ${providerNames} ${totalCalls} times.`,
    };
  }

  return { icon, label: `Used ${providerNames} across ${totalCalls} tool calls.` };
};
