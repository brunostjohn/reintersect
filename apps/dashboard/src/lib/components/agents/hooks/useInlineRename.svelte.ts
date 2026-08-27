import type { Attachment } from "svelte/attachments";
import { mutators } from "@reintersect/zero";
import { useZero } from "@reintersect/zero-svelte";

interface InlineRenameTarget {
  id: string;
  title: string | null;
}

class InlineRename {
  #z = useZero();
  #target: InlineRenameTarget;
  #isEditing = $state(false);
  #pendingRename = $state(false);
  #draft = $state("");

  constructor(target: () => InlineRenameTarget) {
    this.#target = $derived(target());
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

  request = () => {
    this.#pendingRename = true;
  };

  handleMenuCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    if (!this.#pendingRename) return;

    this.#pendingRename = false;
    this.#draft = this.#target.title ?? "";
    this.#isEditing = true;
  };

  selectOnMount: Attachment<HTMLInputElement> = (node) => {
    node.focus();
    node.select();
  };

  commit = () => {
    if (!this.#isEditing) return;
    this.#isEditing = false;

    const nextTitle = this.#draft.trim();
    if (!nextTitle || nextTitle === this.#target.title) return;

    this.#z.mutate(mutators.ai.conversationTitle({ id: this.#target.id, title: nextTitle }));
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

export const useInlineRename = (target: () => InlineRenameTarget) => new InlineRename(target);
