import { dev } from "$lib/constants";
import { useFeatureFlag, usePosthogIdentified } from "$lib/hooks";

export type IntegrationsFlagState = "loading" | "enabled" | "disabled";

class IntegrationsFlagStore {
  readonly #flag = useFeatureFlag(
    () => "integrations",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  readonly #identified = usePosthogIdentified();

  readonly #state = $derived.by((): IntegrationsFlagState => {
    if (!(dev || (this.#identified.current && this.#flag.flagResolved))) return "loading";

    return this.#flag.flagValue ? "enabled" : "disabled";
  });

  get state() {
    return this.#state;
  }

  get enabled() {
    return this.#state === "enabled";
  }
}

export const useIntegrationsFlag = () => new IntegrationsFlagStore();
