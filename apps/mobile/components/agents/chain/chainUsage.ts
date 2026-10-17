import { isWebSearchToolkit } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export interface ToolMeta {
  readonly slug: string;
  readonly toolkitSlug: string;
  readonly name: string;
}

export interface ChainToolUsage {
  readonly usedApps: readonly string[];
  readonly totalCalls: number;
  readonly webSearchCalls: number;
}

interface PresentedCall {
  readonly toolkitSlug: string;
  readonly name: string;
  readonly webSearch: boolean;
}

export const NO_TOOL_USAGE: ChainToolUsage = { usedApps: [], totalCalls: 0, webSearchCalls: 0 };

export const chainToolUsage = (
  toolSlugs: readonly string[],
  metas: readonly ToolMeta[],
): ChainToolUsage => {
  const bySlug = new Map(Array.map(metas, (meta) => [meta.slug, meta] as const));
  const calls = Array.filterMap(toolSlugs, (slug) =>
    Option.map(
      Option.fromNullable(bySlug.get(slug)),
      ({ toolkitSlug, name }): PresentedCall => ({
        toolkitSlug,
        name,
        webSearch: isWebSearchToolkit({ slug: toolkitSlug, name }),
      }),
    ),
  );
  const appCalls = Array.filter(calls, ({ webSearch }) => !webSearch);

  return {
    usedApps: Array.map(
      Array.dedupeWith(appCalls, (left, right) => left.toolkitSlug === right.toolkitSlug),
      ({ name }) => name,
    ),
    totalCalls: appCalls.length,
    webSearchCalls: calls.length - appCalls.length,
  };
};
