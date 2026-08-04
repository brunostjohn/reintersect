import type { FeatureFlagNames } from "@reintersect/effect/services";
import type { FeatureFlagsAndTypes } from "@reintersect/effect/types";
import { onDestroy } from "svelte";
import { dev } from "$app/environment";
import { posthog } from "$lib/posthog";

type FeatureFlagOptions<F extends FeatureFlagNames> = {
  inDevValue?: FeatureFlagsAndTypes[F]["type"];
  fallbackValue?: FeatureFlagsAndTypes[F]["type"];
};

type ReturnsWithFallback<
  F extends FeatureFlagNames,
  Options extends FeatureFlagOptions<F>,
> = Options["fallbackValue"] extends undefined
  ? FeatureFlagsAndTypes[F]["type"] | undefined
  : FeatureFlagsAndTypes[F]["type"] | Options["fallbackValue"];

class FeatureFlagStore<F extends FeatureFlagNames, Options extends FeatureFlagOptions<F>> {
  #flag: F;
  #flagPayload: FeatureFlagsAndTypes[F]["payload"] | undefined;
  #flagValue: ReturnsWithFallback<F, Options> | undefined;
  #options: Options | undefined;

  constructor(flagName: () => F, options?: () => Options) {
    this.#flag = $derived(flagName());
    this.#options = $derived(options?.());

    const handleNewFlags = () => {
      const flagValue = posthog.featureFlags.getFeatureFlag(flagName());
      if (flagValue) {
        this.#flagValue = flagValue as ReturnsWithFallback<F, Options>;
      }

      const payloads = posthog.featureFlags.getFlagPayloads();
      if (payloads[flagName()]) {
        this.#flagPayload = payloads[flagName()] as FeatureFlagsAndTypes[F]["payload"];
      }
    };

    const unlisten = posthog.onFeatureFlags(handleNewFlags.bind(this));

    onDestroy(unlisten);
  }

  get flag(): F {
    return this.#flag;
  }

  get flagValue(): ReturnsWithFallback<F, Options> {
    if (dev && this.#options?.inDevValue !== undefined) return this.#options.inDevValue;

    return this.#options?.fallbackValue ?? this.#flagValue;
  }

  get flagPayload(): FeatureFlagsAndTypes[F]["payload"] | undefined {
    return this.#flagPayload;
  }
}

export const useFeatureFlag = <F extends FeatureFlagNames, Options extends FeatureFlagOptions<F>>(
  flagName: () => F,
  options?: () => Options,
) => new FeatureFlagStore<F, Options>(flagName, options);
