import { posthog } from "$lib/posthog";

// PostHog identify waits on the Zero meMember query, so a flag read before identification resolves
// against the anonymous distinct id. Callers that gate on a flag need to know identification landed
// before they trust a resolved `false`.
class UsePosthogIdentifiedStore {
  #identified = $state(false);

  constructor() {
    $effect(() => {
      this.#identified = posthog._isIdentified();

      return posthog.onFeatureFlags(() => {
        this.#identified = posthog._isIdentified();
      });
    });
  }

  get current() {
    return this.#identified;
  }
}

export const usePosthogIdentified = () => new UsePosthogIdentifiedStore();
