export const ABORT_ERROR_NAME = "AbortError";

interface AbortableSignal {
  readonly aborted: boolean;
}

interface Abortable {
  readonly signal: AbortableSignal;
  abort(reason?: unknown): void;
}

export interface AbortControllerClass {
  readonly prototype: Abortable;
  new (): Abortable;
}

const abortError = () => {
  const error = new Error("This operation was aborted");
  error.name = ABORT_ERROR_NAME;

  return error;
};

export const installAbortReason = (Controller: AbortControllerClass) => {
  const signalPrototype: object = Object.getPrototypeOf(new Controller().signal);
  if ("reason" in signalPrototype) return false;

  const reasons = new WeakMap<AbortableSignal, unknown>();
  const { abort } = Controller.prototype;

  Object.defineProperty(signalPrototype, "reason", {
    configurable: true,
    get(this: AbortableSignal) {
      return reasons.get(this);
    },
  });
  Object.defineProperty(Controller.prototype, "abort", {
    configurable: true,
    writable: true,
    value(this: Abortable, reason?: unknown) {
      if (!this.signal.aborted) reasons.set(this.signal, reason ?? abortError());
      abort.call(this);
    },
  });

  return true;
};
