import type { ProviderOptions } from "@ai-sdk/provider-utils";

export const codexProviderOptions = (promptCacheKey: string) =>
  ({ openai: { promptCacheKey, store: false } }) satisfies ProviderOptions;
