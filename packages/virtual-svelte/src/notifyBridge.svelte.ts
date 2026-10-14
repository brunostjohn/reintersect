import { flushSync } from "svelte";

export class NotifyBridge {
  #version = $state(0);
  #guarded = false;
  #unread = false;

  subscribe() {
    this.#unread = false;
    void this.#version;
  }

  bump() {
    if (this.#unread) return;

    this.#unread = true;
    this.#version += 1;
  }

  notify(sync: boolean) {
    this.bump();
    if (!sync || this.#guarded) return;

    this.#guarded = true;
    try {
      flushSync();
    } finally {
      this.#guarded = false;
    }
  }

  guard<T>(run: () => T): T {
    if (this.#guarded) return run();

    this.#guarded = true;
    try {
      return run();
    } finally {
      this.#guarded = false;
    }
  }

  defer(run: () => void) {
    queueMicrotask(() => {
      try {
        run();
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: deferred mutation failures must stay observable before the rethrow leaves the microtask
        console.error("virtual-svelte deferred mutation failed", error);
        throw error;
      }
    });
  }
}
