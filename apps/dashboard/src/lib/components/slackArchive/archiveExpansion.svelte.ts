import { getContext, setContext } from "svelte";
import { SvelteSet } from "svelte/reactivity";

const ARCHIVE_EXPANSION_CTX_KEY = "slackArchiveExpansion";

class ArchiveExpansion {
  #expanded = new SvelteSet<string>();

  isExpanded(messageId: string) {
    return this.#expanded.has(messageId);
  }

  toggle(messageId: string) {
    if (this.#expanded.has(messageId)) {
      this.#expanded.delete(messageId);
      return;
    }

    this.#expanded.add(messageId);
  }
}

export const provideArchiveExpansion = () =>
  setContext(ARCHIVE_EXPANSION_CTX_KEY, new ArchiveExpansion());

export const useArchiveExpansion = () => getContext<ArchiveExpansion>(ARCHIVE_EXPANSION_CTX_KEY);
