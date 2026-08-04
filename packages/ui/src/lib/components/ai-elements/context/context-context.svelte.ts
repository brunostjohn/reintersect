import { getContext, setContext } from "svelte";

export const PERCENT_MAX = 100;
export const ICON_RADIUS = 10;
export const ICON_VIEWBOX = 24;
export const ICON_CENTER = 12;
export const ICON_STROKE_WIDTH = 2;

export type LanguageModelUsage = {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
};

export type ModelId = string;

export type ContextSchema = {
  usedTokens: number;
  maxTokens: number;
  usage?: LanguageModelUsage;
  modelId?: ModelId;
};

export class ContextClass {
  usedTokens = $state(0);
  maxTokens = $state(0);
  usage = $state<LanguageModelUsage | undefined>(undefined);
  modelId = $state<ModelId | undefined>(undefined);

  constructor(props: ContextSchema) {
    this.usedTokens = props.usedTokens;
    this.maxTokens = props.maxTokens;
    this.usage = props.usage;
    this.modelId = props.modelId;
  }

  get usedPercent() {
    return this.usedTokens / this.maxTokens;
  }

  get displayPercent() {
    return new Intl.NumberFormat("en-US", {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(this.usedPercent);
  }

  get usedTokensFormatted() {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
    }).format(this.usedTokens);
  }

  get maxTokensFormatted() {
    return new Intl.NumberFormat("en-US", {
      notation: "compact",
    }).format(this.maxTokens);
  }

  get circumference() {
    return 2 * Math.PI * ICON_RADIUS;
  }

  get dashOffset() {
    return this.circumference * (1 - this.usedPercent);
  }
}

const contextKey = Symbol("context");

export function setContextValue(contextInstance: ContextClass) {
  setContext(contextKey, contextInstance);
}

export function getContextValue(): ContextClass {
  const context = getContext<ContextClass>(contextKey);

  if (!context) {
    throw new Error("Context components must be used within Context");
  }

  return context;
}

interface EstimateCostUsage {
  input?: number;
  output?: number;
  reasoningTokens?: number;
  cacheReads?: number;
}

interface EstimateCostOptions {
  modelId: string;
  usage: EstimateCostUsage;
}

// Mock function for tokenlens - you'll need to install the actual package
export function estimateCost({ usage }: EstimateCostOptions) {
  // Mock implementation - replace with actual tokenlens
  const inputCost = (usage.input || 0) * 0.000_01;
  const outputCost = (usage.output || 0) * 0.000_03;
  const reasoningCost = (usage.reasoningTokens || 0) * 0.000_02;
  const cacheCost = (usage.cacheReads || 0) * 0.000_005;

  return {
    totalUSD: inputCost + outputCost + reasoningCost + cacheCost,
  };
}
