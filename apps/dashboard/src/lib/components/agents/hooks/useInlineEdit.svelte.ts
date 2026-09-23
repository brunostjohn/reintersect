import type { Attachment } from "svelte/attachments";

interface InlineEditOptions {
  value: () => string | null | undefined;
  onCommit: (next: string) => void;
}

class InlineEdit {
  readonly #options: InlineEditOptions;
  #isEditing = $state(false);
  #pendingEdit = $state(false);
  #draft = $state("");

  constructor(options: InlineEditOptions) {
    this.#options = options;
  }

  get isEditing() {
    return this.#isEditing;
  }

  get draft() {
    return this.#draft;
  }

  set draft(value: string) {
    this.#draft = value;
  }

  start = () => {
    this.#draft = this.#options.value() ?? "";
    this.#isEditing = true;
  };

  request = () => {
    this.#pendingEdit = true;
  };

  handleMenuCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (!this.#pendingEdit) return;

    this.#pendingEdit = false;
    this.start();
  };

  selectOnMount: Attachment<HTMLInputElement> = (node) => {
    node.focus();
    node.select();
  };

  commit = () => {
    if (!this.#isEditing) return;
    this.#isEditing = false;

    const next = this.#draft.trim();
    if (!next || next === this.#options.value()) return;

    this.#options.onCommit(next);
  };

  cancel = () => {
    this.#isEditing = false;
  };

  handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      this.commit();
    }

    if (event.key === "Escape") {
      event.preventDefault();
      this.cancel();
    }
  };
}

export const useInlineEdit = (options: InlineEditOptions) => new InlineEdit(options);
