class ConversationRowDialogs {
  #deleteMounted = $state(false);
  #deleteOpen = $state(false);
  #shareMounted = $state(false);
  #shareOpen = $state(false);

  get deleteMounted() {
    return this.#deleteMounted;
  }

  get deleteOpen() {
    return this.#deleteOpen;
  }

  set deleteOpen(open: boolean) {
    this.#deleteOpen = open;
  }

  get shareMounted() {
    return this.#shareMounted;
  }

  get shareOpen() {
    return this.#shareOpen;
  }

  set shareOpen(open: boolean) {
    this.#shareOpen = open;
  }

  requestDelete = () => {
    this.#deleteMounted = true;
    this.#deleteOpen = true;
  };

  requestShare = () => {
    this.#shareMounted = true;
    this.#shareOpen = true;
  };
}

export const useConversationRowDialogs = () => new ConversationRowDialogs();
