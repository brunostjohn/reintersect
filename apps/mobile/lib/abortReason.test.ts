/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { ABORT_ERROR_NAME, installAbortReason } from "./abortReason";

const createReasonlessController = () => {
  class Signal {
    aborted = false;
    readonly listeners: Array<() => void> = [];
  }

  class Controller {
    readonly signal = new Signal();

    abort(_reason?: unknown) {
      if (this.signal.aborted) return;
      this.signal.aborted = true;
      for (const listener of this.signal.listeners) listener();
    }
  }

  return Controller;
};

interface ReasonSignal {
  readonly aborted: boolean;
  readonly reason?: unknown;
  readonly listeners: Array<() => void>;
}

const signalOf = (controller: { readonly signal: unknown }) => controller.signal as ReasonSignal;

describe("installAbortReason", () => {
  it("keeps the reason a polyfilled controller drops, before abort listeners run", () => {
    const Controller = createReasonlessController();
    const reason = new Error("connect timed out");
    const seen: unknown[] = [];

    expect(installAbortReason(Controller)).toBe(true);

    const controller = new Controller();
    signalOf(controller).listeners.push(() => seen.push(signalOf(controller).reason));
    controller.abort(reason);

    expect(signalOf(controller).aborted).toBe(true);
    expect(seen).toStrictEqual([reason]);
  });

  it("uses an AbortError when no reason is given and keeps the first reason", () => {
    const Controller = createReasonlessController();
    installAbortReason(Controller);

    const controller = new Controller();
    controller.abort();
    controller.abort(new Error("later"));

    expect((signalOf(controller).reason as Error).name).toBe(ABORT_ERROR_NAME);
  });

  it("leaves a controller that already supports reasons alone", () => {
    class Signal {
      readonly aborted = false;

      get reason() {
        return "native";
      }
    }

    class Controller {
      readonly signal = new Signal();

      abort(_reason?: unknown) {}
    }

    const original = Controller.prototype.abort;

    expect(installAbortReason(Controller)).toBe(false);
    expect(Controller.prototype.abort).toBe(original);
  });
});
