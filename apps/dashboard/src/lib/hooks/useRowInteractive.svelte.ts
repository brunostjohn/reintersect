import {
  ROW_INTERACTIVE_EXIT_OVERSCAN,
  useRowUpgrades,
  useRowVisibility,
} from "$lib/components/zero";

class RowInteractiveStore {
  #rowUpgrades = useRowUpgrades();
  #rowVisibility = useRowVisibility();
  #ready = $state(false);

  constructor(getTarget: () => HTMLElement | null) {
    $effect(() => {
      const target = getTarget();
      if (!target) return;
      if (!this.#rowVisibility) {
        this.#ready = true;
        return;
      }

      let cancelUpgrade: (() => void) | undefined;

      const offEnter = this.#rowVisibility.observe(target, (near) => {
        if (!near) {
          cancelUpgrade?.();
          cancelUpgrade = undefined;
          return;
        }

        if (this.#ready || cancelUpgrade !== undefined) return;

        if (this.#rowUpgrades === undefined) {
          this.#ready = true;
          return;
        }

        cancelUpgrade = this.#rowUpgrades.request(() => {
          cancelUpgrade = undefined;
          this.#ready = true;
        });
      });

      const offExit = this.#rowVisibility.observe(
        target,
        (withinExitBand) => {
          if (withinExitBand) return;
          cancelUpgrade?.();
          cancelUpgrade = undefined;
          this.#ready = false;
        },
        { rootMargin: ROW_INTERACTIVE_EXIT_OVERSCAN },
      );

      return () => {
        offEnter();
        offExit();
        cancelUpgrade?.();
      };
    });
  }

  get ready() {
    return this.#ready;
  }
}

export const useRowInteractive = (getTarget: () => HTMLElement | null) =>
  new RowInteractiveStore(getTarget);
