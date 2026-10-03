import type { Component } from "svelte";
import type { SVGAttributes } from "svelte/elements";
import { m } from "@reintersect/copy/messages";
import { ClaudeIcon, OpenAIIcon } from "$lib/components/agents/icons";

export const AGENT_META_CHIP_CLASS =
  "flex shrink-0 items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5 text-[11px] leading-none";

const VERSION_TOKEN = /^[\d.]+$/;

const mergeVersionTokens = (tokens: readonly string[]) =>
  tokens.reduce<string[]>((merged, token) => {
    const previous = merged.at(-1);

    if (previous !== undefined && VERSION_TOKEN.test(previous) && VERSION_TOKEN.test(token)) {
      merged[merged.length - 1] = `${previous}.${token}`;
      return merged;
    }

    merged.push(token);
    return merged;
  }, []);

const formatTokens = (tokens: readonly string[]) =>
  mergeVersionTokens(tokens)
    .map((token) =>
      VERSION_TOKEN.test(token) ? token : `${token.charAt(0).toUpperCase()}${token.slice(1)}`,
    )
    .join(" ");

export const formatAgentModelName = (modelId: string | null) => {
  if (!modelId) return undefined;

  const tokens = modelId.split("-");
  if (tokens[0] === "claude" && tokens.length > 1) return formatTokens(tokens.slice(1));
  if (tokens[0] === "gpt" && tokens.length > 1) return `GPT-${formatTokens(tokens.slice(1))}`;

  return formatTokens(tokens);
};

const REASONING_EFFORT_LABELS: Partial<Record<string, string>> = {
  low: m.agents_reasoning_effort_low(),
  medium: m.agents_reasoning_effort_medium(),
  high: m.agents_reasoning_effort_high(),
  xhigh: m.agents_reasoning_effort_xhigh(),
  max: m.agents_reasoning_effort_max(),
};

export const formatReasoningEffort = (effort: string | null) => {
  if (!effort) return undefined;

  return REASONING_EFFORT_LABELS[effort] ?? `${effort.charAt(0).toUpperCase()}${effort.slice(1)}`;
};

type ProviderIconComponent = Component<SVGAttributes<SVGSVGElement>>;

const PROVIDER_ICONS: Partial<Record<string, ProviderIconComponent>> = {
  AnthropicClaudeCode: ClaudeIcon,
  OpenAICodex: OpenAIIcon,
};

export const providerIconFor = (modelProvider: string | null) =>
  modelProvider ? PROVIDER_ICONS[modelProvider] : undefined;
