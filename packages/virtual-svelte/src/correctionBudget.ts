export interface CorrectionBudgetOptions {
  write: (delta: number) => void;
  divert?: (delta: number) => boolean;
  schedule?: (run: () => void) => void;
}

const scheduleFrame = (run: () => void) => {
  requestAnimationFrame(run);
};

export class CorrectionBudget {
  readonly #write: (delta: number) => void;
  readonly #divert: ((delta: number) => boolean) | null;
  readonly #schedule: (run: () => void) => void;
  #pendingDelta = 0;
  #scheduled = false;
  #lastSign = 0;
  #signAlternations = 0;

  constructor({ write, divert, schedule = scheduleFrame }: CorrectionBudgetOptions) {
    this.#write = write;
    this.#divert = divert ?? null;
    this.#schedule = schedule;
  }

  get pending() {
    return this.#scheduled;
  }

  get signAlternations() {
    return this.#signAlternations;
  }

  submit(delta: number) {
    this.#pendingDelta += delta;
    if (this.#scheduled) return;

    this.#scheduled = true;
    this.#schedule(() => this.#apply());
  }

  drain() {
    const delta = this.#pendingDelta;
    this.#pendingDelta = 0;
    return delta;
  }

  #apply() {
    this.#scheduled = false;
    const delta = this.#pendingDelta;
    this.#pendingDelta = 0;
    if (delta === 0) return;
    if (this.#divert?.(delta) === true) return;

    const sign = Math.sign(delta);
    if (this.#lastSign !== 0 && sign === -this.#lastSign) this.#signAlternations += 1;
    this.#lastSign = sign;
    this.#write(delta);
  }
}
