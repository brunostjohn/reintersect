import type { FeatureFlagNames } from "@reintersect/effect/services";
import type { FeatureFlagsAndTypes } from "@reintersect/effect/types";
import { onDestroy } from "svelte";
import { dev } from "$app/environment";
import { posthog } from "$lib/posthog";

type FeatureFlagOptions<F extends FeatureFlagNames> = {
  inDevValue: FeatureFlagsAndTypes[F]["type"];
};

class FeatureFlagStore<F extends FeatureFlagNames> {
  #flag: F;
  #flagValue: FeatureFlagsAndTypes[F]["type"] | undefined;
  #flagPayload: FeatureFlagsAndTypes[F]["payload"] | undefined;
  #options: FeatureFlagOptions<F> | undefined;

  constructor(flagName: () => F, options?: () => FeatureFlagOptions<F>) {
    this.#flag = $derived(flagName());
    this.#options = $derived(options?.());

    const handleNewFlags = () => {
      const flagValue = posthog.featureFlags.getFeatureFlag(flagName());
      if (flagValue) {
        this.#flagValue = flagValue as FeatureFlagsAndTypes[F]["type"];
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

  get flagValue(): FeatureFlagsAndTypes[F]["type"] | undefined {
    if (dev && this.#options?.inDevValue) return this.#options.inDevValue;

    return this.#flagValue;
  }

  get flagPayload(): FeatureFlagsAndTypes[F]["payload"] | undefined {
    return this.#flagPayload;
  }
}

export const useFeatureFlag = <F extends FeatureFlagNames>(
  flagName: () => F,
  options?: () => FeatureFlagOptions<F>,
) => new FeatureFlagStore<F>(flagName, options);
