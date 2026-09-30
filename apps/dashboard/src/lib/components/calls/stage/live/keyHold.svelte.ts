import { on } from "svelte/events";

const EDITABLE_TARGET =
  // i18n-ignore: CSS selector for editable targets, never rendered
  "input, textarea, select, [contenteditable]:not([contenteditable='false']), .ProseMirror";

export interface KeyHoldOptions {
  readonly key: string;
  readonly enabled: () => boolean;
  readonly onHold: () => void;
}

export const isEditable = (target: EventTarget | null) =>
  target instanceof Element && target.closest(EDITABLE_TARGET) !== null;

const hasModifier = (event: KeyboardEvent) =>
  event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;

const matchesKey = (event: KeyboardEvent, key: string) => event.key?.toLowerCase() === key;

export const isStageKeyEvent = (event: KeyboardEvent, key: string) =>
  matchesKey(event, key) && !hasModifier(event) && !isEditable(event.target);

export class KeyHold {
  #held = $state(false);

  constructor(options: KeyHoldOptions) {
    $effect(() => {
      if (!options.enabled()) return;

      const offs = [
        on(window, "keydown", (event) => {
          if (event.repeat || this.#held || !isStageKeyEvent(event, options.key)) return;

          this.#held = true;
          options.onHold();
        }),
        on(window, "keyup", (event) => {
          if (matchesKey(event, options.key)) this.#release();
        }),
        on(window, "blur", () => this.#release()),
        on(document, "visibilitychange", () => {
          if (document.visibilityState === "hidden") this.#release();
        }),
      ];

      return () => {
        for (const off of offs) off();
        this.#release();
      };
    });
  }

  get held() {
    return this.#held;
  }

  #release() {
    this.#held = false;
  }
}
