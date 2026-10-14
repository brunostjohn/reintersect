import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema";
import { page } from "$app/state";
import { dev } from "$lib/constants";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { usePosthogIdentified } from "$lib/hooks/usePosthogIdentified.svelte";
import { posthog } from "$lib/posthog";
import { APP_STARTUP_TIMEOUT_MS } from "$lib/stores/appStartup.svelte";

const PLAYWRIGHT = String(import.meta.env.VITE_PLAYWRIGHT) === "true";

const E2E_CIRCLE_CHAT = "__REINTERSECT_E2E_CIRCLE_CHAT__";

const circleChatInDev = () =>
  !PLAYWRIGHT || typeof window === "undefined" || Reflect.get(window, E2E_CIRCLE_CHAT) !== false;

class CircleChatFlagStore {
  readonly #identified = usePosthogIdentified();
  readonly #flag = useFeatureFlag(
    () => CIRCLE_CHAT_FLAG,
    () => ({ inDevValue: circleChatInDev(), fallbackValue: false }),
  );
  #flagsLoaded = $state(posthog.flagsEndpointWasHit);
  #timedOutAt = $state<string | null>(null);

  readonly #flagsResolved = $derived(
    dev || (this.#identified.current && (this.#flag.flagResolved || this.#flagsLoaded)),
  );
  readonly #heldOff = $derived(this.#timedOutAt !== null && this.#timedOutAt === page.url.pathname);
  readonly #resolved = $derived(this.#flagsResolved || this.#timedOutAt !== null);
  readonly #flagValue = $derived.by(() => {
    if (!this.#resolved) return undefined;
    if (this.#heldOff) return false;

    return this.#flagsResolved && this.#flag.flagValue === true;
  });

  constructor() {
    $effect(() =>
      posthog.onFeatureFlags(() => {
        this.#flagsLoaded = posthog.flagsEndpointWasHit;
      }),
    );

    $effect(() => {
      if (this.#resolved) return;

      const timer = setTimeout(() => {
        this.#timedOutAt = page.url.pathname;
      }, APP_STARTUP_TIMEOUT_MS);

      return () => clearTimeout(timer);
    });
  }

  get resolved() {
    return this.#resolved;
  }

  get flagValue() {
    return this.#flagValue;
  }
}

export const useCircleChatFlag = () => new CircleChatFlagStore();
