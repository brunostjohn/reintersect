import { dev, forceNonDevFeatureFlags } from "$lib/constants";
import { posthog } from "$lib/posthog";
import { useFeatureFlag } from "./useFeatureFlag.svelte";

class AgentsFeatureStore {
  #flag;
  #identified = $state(false);

  constructor() {
    this.#flag = useFeatureFlag(
      () => "agents",
      () => ({
        inDevValue: true,
        fallbackValue: false,
      }),
    );

    $effect(() => {
      this.#identified = posthog._isIdentified();

      return posthog.onFeatureFlags(() => {
        this.#identified = posthog._isIdentified();
      });
    });
  }

  get enabled() {
    return this.#flag.flagValue;
  }

  get resolved() {
    return dev || forceNonDevFeatureFlags || (this.#identified && this.#flag.flagResolved);
  }
}

export const useAgentsFeature = () => new AgentsFeatureStore();
