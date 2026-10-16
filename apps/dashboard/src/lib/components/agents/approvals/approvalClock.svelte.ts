const TICK_MS = 1000;

class ApprovalClock {
  #nowMs = $state(Date.now());

  constructor(running: () => boolean) {
    $effect(() => {
      if (!running()) return;

      this.#nowMs = Date.now();
      const timer = setInterval(() => {
        this.#nowMs = Date.now();
      }, TICK_MS);

      return () => clearInterval(timer);
    });
  }

  get nowMs() {
    return this.#nowMs;
  }
}

export const useApprovalClock = (running: () => boolean) => new ApprovalClock(running);
