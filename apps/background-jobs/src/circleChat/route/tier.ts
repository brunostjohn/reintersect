import type { ProviderRoute, ServiceTier } from "./types.ts";
import { Match } from "effect";

export const ULTRAFAST_MAX_OUTPUT_TOKENS = 4096;

export interface TierRequest {
  readonly providerOrder?: ReadonlyArray<string>;
  readonly maxOutputTokens?: number;
}

export const tierRequest = ({ tier = "standard" }: Pick<ProviderRoute, "tier">) =>
  Match.value<ServiceTier>(tier).pipe(
    Match.when("standard", (): TierRequest => ({})),
    Match.when("fast", (): TierRequest => ({ providerOrder: ["openai/fast"] })),
    Match.when(
      "ultrafast",
      (): TierRequest => ({
        providerOrder: ["openai/ultrafast", "openai/fast"],
        maxOutputTokens: ULTRAFAST_MAX_OUTPUT_TOKENS,
      }),
    ),
    Match.exhaustive,
  );
