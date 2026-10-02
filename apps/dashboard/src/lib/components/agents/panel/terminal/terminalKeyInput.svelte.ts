import type { Terminal } from "@xterm/xterm";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { controlCharacterFor, isTerminalToggleShortcut } from "./terminalKeys";

export class StickyCtrl {
  #pressed = $state(false);

  get pressed() {
    return this.#pressed;
  }

  toggle() {
    this.#pressed = !this.#pressed;
  }

  release() {
    this.#pressed = false;
  }

  handleKey(event: KeyboardEvent, input: (sequence: string) => void) {
    if (isTerminalToggleShortcut(event)) return false;
    if (!this.#pressed || event.type !== "keydown") return true;
    if (event.ctrlKey || event.metaKey || event.altKey) return true;

    const control = controlCharacterFor(event.key);
    if (control === undefined) return true;

    event.preventDefault();
    this.#pressed = false;
    input(control);

    return false;
  }

  translate(data: string) {
    const control = this.#pressed && data.length === 1 ? controlCharacterFor(data) : undefined;
    if (control !== undefined) this.#pressed = false;

    return control ?? data;
  }
}

export const pasteClipboard = (terminal: Terminal) => {
  void navigator.clipboard.readText().then(
    (text) => terminal.paste(text),
    () => {
      toast(m.agents_terminal_clipboard_blocked());
    },
  );
};
