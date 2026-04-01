class TypingStore {
  typers = $state<Record<string, number>>({});
  timeoutIds: Record<string, ReturnType<typeof setTimeout>> = {};
  TYPING_TIMEOUT = 15_000; // max timeout for typing indication without activity

  update({ userId, type }: { userId: string; type: "typing" | "endTyping" }) {
    if (type === "endTyping") {
      this.#clearUser(userId);
      return;
    }

    clearTimeout(this.timeoutIds[userId]);

    this.typers[userId] = Date.now();

    this.timeoutIds[userId] = setTimeout(() => {
      this.#clearUser(userId);
    }, this.TYPING_TIMEOUT);
  }

  #clearUser(userId: string) {
    clearTimeout(this.timeoutIds[userId]);
    delete this.timeoutIds[userId];
    delete this.typers[userId];
  }

  getTypers() {
    return Object.keys(this.typers);
  }

  isTyping(userId: string): boolean {
    return userId in this.typers;
  }

  clear() {
    Object.keys(this.timeoutIds).forEach((userId) => {
      clearTimeout(this.timeoutIds[userId]);
      delete this.timeoutIds[userId];
    });

    this.typers = {};
  }
}

export const useTyping = () => new TypingStore();
