import { platform } from "@todesktop/client-core";
import { onMount } from "svelte";

class UseIsDesktopStore {
  #isDesktop = $state(false);

  constructor() {
    onMount(() => {
      const timeoutId = setTimeout(() => {
        if (globalThis.RE_IN_DESKTOP_ENV || platform.todesktop.isDesktopApp()) {
          this.#isDesktop = true;
        }
      }, 500);

      return () => clearTimeout(timeoutId);
    });
  }

  get current() {
    return this.#isDesktop;
  }
}

export type DesktopStore = UseIsDesktopStore;
export const useIsDesktop = () => new UseIsDesktopStore();
