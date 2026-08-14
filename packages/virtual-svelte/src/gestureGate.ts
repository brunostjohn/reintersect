export interface GateFlushContext {
  reasons: readonly string[];
  totalDelta: number;
}

export type GateFlush = (context: GateFlushContext) => void;

export class GestureGate {
  readonly #flush: GateFlush;
  readonly #reasons: string[] = [];
  #totalDelta = 0;
  #held = false;

  constructor(flush: GateFlush) {
    this.#flush = flush;
  }

  get held() {
    return this.#held;
  }

  get pendingReasons(): readonly string[] {
    return this.#reasons;
  }

  hold() {
    this.#held = true;
  }

  capture(reason: string, delta: number) {
    if (!this.#held) return false;

    this.#reasons.push(reason);
    this.#totalDelta += delta;
    return true;
  }

  submit(reason: string, delta: number, applyNow: (delta: number) => void) {
    if (this.capture(reason, delta)) return;

    applyNow(delta);
  }

  release() {
    if (!this.#held) return;

    this.#held = false;
    if (this.#reasons.length === 0) return;

    const context = { reasons: [...this.#reasons], totalDelta: this.#totalDelta };
    this.#reasons.length = 0;
    this.#totalDelta = 0;
    this.#flush(context);
  }

  discard() {
    this.#held = false;
    this.#reasons.length = 0;
    this.#totalDelta = 0;
  }
}
