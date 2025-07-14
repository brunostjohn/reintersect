interface SuggestionStateRef {
  isOpen: boolean;
}

class SuggestionState {
  #suggestionState: Map<string, SuggestionStateRef> = $state(new Map<string, SuggestionStateRef>());

  constructor() {}

  __dont_use_outside_debugging_get_map() {
    return this.#suggestionState;
  }

  attachSuggestion(suggestionId: string, isOpen = false) {
    this.#suggestionState.set(suggestionId, {
      isOpen,
    });
  }

  detachSuggestion(suggestionId: string) {
    this.#suggestionState.delete(suggestionId);
  }

  setIsOpen(suggestionId: string, isOpen: boolean) {
    const suggestionState = this.#suggestionState.get(suggestionId);
    if (!suggestionState) return;

    suggestionState.isOpen = isOpen;
  }

  checkOpen(suggestionId: string) {
    const suggestionState = this.#suggestionState.get(suggestionId);
    if (!suggestionState) return false;

    return suggestionState.isOpen;
  }

  checkOpenByPrefix(prefix: string) {
    for (const [stateKey, suggestionState] of this.#suggestionState.entries()) {
      if (!stateKey.includes(prefix)) continue;

      if (suggestionState.isOpen) {
        return true;
      }
    }

    return false;
  }
}

const globalSuggestionState = { current: new SuggestionState() };

export const useSuggestionState = () => globalSuggestionState.current;
