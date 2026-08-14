import type { CorrectionBudget } from "./correctionBudget";
import type { GestureGate } from "./gestureGate";
import type { OwnershipState, ProgOwner, SensorKind } from "./types";

const PRIORITY: Record<ProgOwner, number> = {
  restore: 4,
  permalink: 3,
  jump: 2,
  initialEnd: 1,
  followEnd: 0,
};

export interface AcquireOptions {
  abort?: () => void;
}

export interface UserEventOptions {
  input: SensorKind;
  momentum?: boolean;
}

export interface SettleOptions {
  withinEndSlack: boolean;
}

export interface ScrollOwnershipOptions {
  isWithinEndSlack?: () => boolean;
}

export class ScrollOwnership {
  readonly #isWithinEndSlack: (() => boolean) | null;
  #state: OwnershipState = { kind: "userIdle" };
  #abort: (() => void) | null = null;
  #settledWithinEndSlack = false;

  constructor({ isWithinEndSlack }: ScrollOwnershipOptions = {}) {
    this.#isWithinEndSlack = isWithinEndSlack ?? null;
  }

  get state() {
    return this.#state;
  }

  get freezeTotal() {
    return this.#state.kind === "userScrolling" && this.#state.input === "trackDrag";
  }

  ownedBy(owner: ProgOwner) {
    return this.#state.kind === "prog" && this.#state.owner === owner;
  }

  acquire(owner: ProgOwner, { abort }: AcquireOptions = {}): boolean {
    const state = this.#state;
    if (state.kind === "userScrolling") return false;
    if (state.kind === "prog" && PRIORITY[owner] <= PRIORITY[state.owner]) return false;
    if (owner === "followEnd" && !this.#withinEndSlack()) return false;

    if (state.kind === "prog") this.#takeAbort()?.();
    if (owner !== "followEnd") this.#settledWithinEndSlack = false;
    this.#state = { kind: "prog", owner };
    this.#abort = abort ?? null;
    return true;
  }

  release(owner: ProgOwner) {
    if (!this.ownedBy(owner)) return;

    this.#state = { kind: "userIdle" };
    this.#abort = null;
  }

  userEvent({ input, momentum = false }: UserEventOptions) {
    if (this.#state.kind === "prog") this.#takeAbort()?.();
    this.#settledWithinEndSlack = false;
    this.#state = { kind: "userScrolling", input, momentum };
  }

  settle({ withinEndSlack }: SettleOptions) {
    this.#settledWithinEndSlack = withinEndSlack;
    if (this.#state.kind === "userScrolling") this.#state = { kind: "userIdle" };
  }

  reset() {
    this.#takeAbort()?.();
    this.#state = { kind: "userIdle" };
    this.#settledWithinEndSlack = false;
  }

  #withinEndSlack() {
    return this.#settledWithinEndSlack || (this.#isWithinEndSlack?.() ?? false);
  }

  #takeAbort() {
    const abort = this.#abort;
    this.#abort = null;
    return abort;
  }
}

export interface WritePathsOptions {
  ownership: ScrollOwnership;
  gate: GestureGate;
  budget: CorrectionBudget;
}

export interface WritePaths {
  intentWrite: (owner: ProgOwner, write: () => void) => boolean;
  invariantWrite: (reason: string, delta: number) => void;
}

export const createWritePaths = ({ ownership, gate, budget }: WritePathsOptions): WritePaths => ({
  intentWrite: (owner, write) => {
    if (!ownership.ownedBy(owner)) return false;

    write();
    return true;
  },
  invariantWrite: (reason, delta) => {
    gate.submit(reason, delta, (released) => budget.submit(released));
  },
});
