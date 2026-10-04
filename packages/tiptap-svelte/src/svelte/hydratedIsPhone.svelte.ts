import { useIsPhone } from "@reintersect/ui/isMobile";
import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";

class HydratedIsPhone {
  readonly #hydration = useContentHydration();
  readonly #isPhone = useIsPhone();

  get current() {
    return this.#hydration.current && this.#isPhone.current;
  }
}

export const useHydratedIsPhone = () => new HydratedIsPhone();
