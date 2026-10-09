import { dev } from "$lib/constants";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { usePosthogIdentified } from "$lib/hooks/usePosthogIdentified.svelte";

class PassportFeatureStore {
  readonly #identified = usePosthogIdentified();
  readonly #flag = useFeatureFlag(
    () => "passport",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  readonly #resolved = $derived(dev || (this.#identified.current && this.#flag.flagResolved));
  readonly #current = $derived(this.#resolved && this.#flag.flagValue === true);

  get resolved() {
    return this.#resolved;
  }

  get current() {
    return this.#current;
  }
}

export const usePassportFeature = () => new PassportFeatureStore();
