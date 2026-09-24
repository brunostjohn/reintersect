import type { Editor } from "@tiptap/core";
import type { SuggestionKeyDownProps } from "@tiptap/suggestion";

interface UseReferenceSearchSelectionOptions {
  editor: () => Editor;
  menuId: string;
  identity: () => string;
  actionIds: () => readonly string[];
  fallbackId: () => string;
  dismiss: () => void;
  onTab?: (event: KeyboardEvent) => boolean;
}

class ReferenceSearchSelection {
  readonly #options: UseReferenceSearchSelectionOptions;
  #active = $state({ identity: "", id: "" });
  #pointerMoved = false;
  #resting: { identity: string; id: string } | undefined;
  #identity: string;
  #actionIds: readonly string[];
  #selectedId: string;

  constructor(options: UseReferenceSearchSelectionOptions) {
    this.#options = options;
    this.#identity = $derived(options.identity());
    this.#actionIds = $derived(options.actionIds());
    this.#selectedId = $derived(
      this.#active.identity === this.#identity && this.#actionIds.includes(this.#active.id)
        ? this.#active.id
        : options.fallbackId(),
    );

    $effect(() => {
      const input = options.editor().view.dom;
      input.setAttribute("aria-controls", options.menuId);
      input.setAttribute("aria-activedescendant", this.#selectedId);

      return () => {
        input.removeAttribute("aria-controls");
        input.removeAttribute("aria-activedescendant");
      };
    });

    $effect(() => {
      const follow = () => {
        this.#pointerMoved = true;
        if (this.#resting) this.#active = this.#resting;
        this.#resting = undefined;
        window.removeEventListener("mousemove", follow);
      };
      window.addEventListener("mousemove", follow);

      return () => window.removeEventListener("mousemove", follow);
    });
  }

  get selectedId() {
    return this.#selectedId;
  }

  #choose = (id: string) => {
    this.#active = { identity: this.#identity, id };
  };

  select = (id: string) => {
    if (this.#pointerMoved) this.#choose(id);
    else this.#resting = { identity: this.#identity, id };
  };

  onKeyDown = ({ event }: Pick<SuggestionKeyDownProps, "event">) => {
    if (event.isComposing) return false;

    switch (event.key) {
      case "Tab":
        return this.#options.onTab?.(event) ?? false;
      case "Escape":
        this.#options.dismiss();
        return true;
      case "ArrowDown":
      case "ArrowUp": {
        const ids = this.#actionIds;
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const index = ids.indexOf(this.#selectedId);
        const next = ids[(index + direction + ids.length) % ids.length];
        if (next) this.#choose(next);

        return true;
      }
      case "Home":
      case "End": {
        const next = event.key === "Home" ? this.#actionIds[0] : this.#actionIds.at(-1);
        if (next) this.#choose(next);

        return true;
      }
      case "Enter":
        document.getElementById(this.#selectedId)?.click();
        return true;
      default:
        return false;
    }
  };
}

export const cycleFilter = <T>(
  filters: ReadonlyArray<{ readonly value: T }>,
  current: T,
  event: KeyboardEvent,
  select: (value: T) => void,
) => {
  const index = filters.findIndex((item) => item.value === current);
  const next = filters[(index + (event.shiftKey ? -1 : 1) + filters.length) % filters.length];
  if (next) select(next.value);

  return true;
};

export type ReferenceSearchSelectionState = ReferenceSearchSelection;

export const useReferenceSearchSelection = (options: UseReferenceSearchSelectionOptions) =>
  new ReferenceSearchSelection(options);
