import type { Editor } from "@tiptap/core";

const TABLE_UI_SELECTOR = "[data-table-bar], [data-table-chrome]";

export class TableBarFocus {
  #inside = $state(false);

  get inside() {
    return this.#inside;
  }

  track = (editor: Editor) => {
    const root = editor.view.dom;
    const pending = { timer: 0 };
    const owns = (target: EventTarget | null) =>
      target instanceof Node &&
      (root.contains(target) ||
        (target instanceof Element && target.closest(TABLE_UI_SELECTOR) !== null));
    const followFocus = (event: FocusEvent) => {
      this.#inside = owns(event.target);
    };
    const followPress = (event: PointerEvent) => {
      if (event.target === document.documentElement) return;

      this.#inside = owns(event.target);
    };
    const recheckAfterEditorBlur = () => {
      window.clearTimeout(pending.timer);
      pending.timer = window.setTimeout(() => {
        this.#inside = owns(document.activeElement);
      }, 0);
    };

    this.#inside = owns(document.activeElement);
    document.addEventListener("focusin", followFocus, true);
    document.addEventListener("pointerdown", followPress, true);
    root.addEventListener("focusout", recheckAfterEditorBlur);

    return () => {
      window.clearTimeout(pending.timer);
      document.removeEventListener("focusin", followFocus, true);
      document.removeEventListener("pointerdown", followPress, true);
      root.removeEventListener("focusout", recheckAfterEditorBlur);
    };
  };
}
