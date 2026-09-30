import { dev } from "$lib/constants";
import { useFeatureFlag } from "./useFeatureFlag.svelte";
import { usePosthogIdentified } from "./usePosthogIdentified.svelte";

class CallsLiveFeatureStore {
  readonly #identified = usePosthogIdentified();
  readonly #flag = useFeatureFlag(
    () => "callsLive",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  readonly #resolved = $derived(dev || (this.#identified.current && this.#flag.flagResolved));

  get resolved() {
    return this.#resolved;
  }

  get current() {
    return this.#resolved && this.#flag.flagValue === true;
  }
}

export const useCallsLiveFeature = () => new CallsLiveFeatureStore();
