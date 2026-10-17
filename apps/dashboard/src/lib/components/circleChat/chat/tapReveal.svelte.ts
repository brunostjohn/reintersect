import { on } from "svelte/events";

const ACTION_SELECTOR = "[data-chat-actions] button";

const OWN_TAP_SELECTOR =
  "a[href], button, input, select, textarea, label, summary, [contenteditable='true'], [role='button'], [role='checkbox'], [role='link'], [role='menuitem']";

class TapRevealStore {
  #pinned = $state(false);
  readonly #enabled: () => boolean;

  constructor(getTarget: () => HTMLElement | null, enabled: () => boolean) {
    this.#enabled = enabled;

    $effect(() => {
      const target = getTarget();
      if (target === null) return;

      const press = { touch: false };

      const ownTap = (element: Element) => {
        const control = element.closest(OWN_TAP_SELECTOR);

        return control !== null && target.contains(control);
      };

      const offs = [
        on(
          target,
          "touchstart",
          () => {
            press.touch = true;
          },
          { passive: true },
        ),
        on(target, "pointerdown", (event) => {
          if (event.pointerType === "mouse") press.touch = false;
        }),
        on(target, "click", (event) => {
          if (!(event.target instanceof Element)) return;
          if (event.target.closest(ACTION_SELECTOR) !== null) {
            this.#pinned = false;
            return;
          }
          if (press.touch && this.#enabled() && !ownTap(event.target)) this.#pinned = true;
        }),
      ];

      return () => {
        for (const off of offs) off();
      };
    });

    $effect(() => {
      const target = getTarget();
      if (target === null || !this.#pinned) return;

      return on(
        document,
        "pointerdown",
        (event) => {
          if (event.target instanceof Node && target.contains(event.target)) return;

          this.#pinned = false;
        },
        { capture: true },
      );
    });
  }

  get pinned() {
    return this.#pinned && this.#enabled();
  }
}

export const useTapReveal = (getTarget: () => HTMLElement | null, enabled: () => boolean) =>
  new TapRevealStore(getTarget, enabled);
