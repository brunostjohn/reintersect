import type { FeatureFlagNames } from "@reintersect/effect/services";
import type { FeatureFlagsAndTypes } from "@reintersect/effect/types";
import { dev, forceNonDevFeatureFlags } from "$lib/constants";
import { posthog } from "$lib/posthog";

interface FeatureFlagOptions<F extends FeatureFlagNames> {
  inDevValue?: FeatureFlagsAndTypes[F]["type"];
  fallbackValue?: FeatureFlagsAndTypes[F]["type"];
}

type ReturnsWithFallback<
  F extends FeatureFlagNames,
  Options extends FeatureFlagOptions<F>,
> = undefined extends Options["fallbackValue"]
  ? FeatureFlagsAndTypes[F]["type"] | undefined
  : FeatureFlagsAndTypes[F]["type"];

class FeatureFlagStore<F extends FeatureFlagNames, Options extends FeatureFlagOptions<F>> {
  #flag;
  #options;
  #result;
  #resolved;
  #value: ReturnsWithFallback<F, Options>;

  constructor(flagName: () => F, options?: () => Options) {
    this.#flag = $derived(flagName());
    this.#options = $derived(options?.());
    this.#result = $state.raw(posthog.getFeatureFlagResult(flagName()));
    this.#resolved = $derived(
      forceNonDevFeatureFlags ||
        (dev && this.#options?.inDevValue !== undefined) ||
        this.#result !== undefined,
    );
    this.#value = $derived.by(() => {
      const devValue = dev && !forceNonDevFeatureFlags ? this.#options?.inDevValue : undefined;
      const resolved = this.#result?.variant ?? this.#result?.enabled;
      const value = devValue ?? resolved ?? this.#options?.fallbackValue;

      return value as ReturnsWithFallback<F, Options>;
    });

    $effect(() => {
      const flag = this.#flag;

      this.#result = posthog.getFeatureFlagResult(flag);

      return posthog.onFeatureFlags(() => {
        this.#result = posthog.getFeatureFlagResult(flag);
      });
    });
  }

  get flag() {
    return this.#flag;
  }

  get flagValue() {
    return this.#value;
  }

  get flagResolved() {
    return this.#resolved;
  }

  get flagPayload() {
    return this.#result?.payload as FeatureFlagsAndTypes[F]["payload"] | undefined;
  }
}

export const useFeatureFlag = <F extends FeatureFlagNames, Options extends FeatureFlagOptions<F>>(
  flagName: () => F,
  options?: () => Options,
) => new FeatureFlagStore<F, Options>(flagName, options);
