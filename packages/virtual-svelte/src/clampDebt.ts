import {
  type ClampedWrite,
  recordedScrollTo,
  SCROLL_WRITE_TOLERANCE_PX,
  type ScrollWriteLedger,
} from "./scrollWriteLedger";

export interface SettleClampDebtOptions {
  ledger: ScrollWriteLedger;
  element: Element;
}

export class ClampDebt {
  #pending: ClampedWrite | null = null;

  get pending() {
    return this.#pending !== null;
  }

  record(clamp: ClampedWrite) {
    this.#pending = clamp;
  }

  settle({ ledger, element }: SettleClampDebtOptions) {
    const pending = this.#pending;
    this.#pending = null;
    if (pending === null) return false;
    if (Math.abs(element.scrollTop - pending.applied) >= SCROLL_WRITE_TOLERANCE_PX) return false;
    if (ledger.capture(pending.intended - element.scrollTop)) return true;

    recordedScrollTo({ ledger, element, target: pending.intended });
    return true;
  }
}
