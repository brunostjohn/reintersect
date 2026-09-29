import type { Virtualizer, VirtualizerOptions } from "@tanstack/virtual-core";

export const SCROLL_WRITE_TOLERANCE_PX = 1.5;
const MAX_RECORDS = 8;

export type ScrollWriteKind = "programmatic" | "user";

export type LedgerListener = (kind: ScrollWriteKind, offset: number) => void;

export type WriteCapture = (delta: number) => boolean;

export interface ReconcileWriteOptions {
  intended: number;
  applied: number;
  previous: number;
}

export interface ClampedWrite {
  intended: number;
  applied: number;
}

export class ScrollWriteLedger {
  readonly #intents: number[] = [];
  readonly #listeners = new Set<LedgerListener>();
  #observed: number | null = null;
  #capture: WriteCapture | null = null;

  subscribe(listener: LedgerListener) {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  installCapture(capture: WriteCapture) {
    this.#capture = capture;
    return () => {
      if (this.#capture === capture) this.#capture = null;
    };
  }

  capture(delta: number) {
    return this.#capture?.(delta) ?? false;
  }

  record(offset: number) {
    this.#intents.push(offset);
    if (this.#intents.length > MAX_RECORDS) this.#intents.shift();
  }

  reconcile({ intended, applied, previous }: ReconcileWriteOptions) {
    const index = this.#intents.lastIndexOf(intended);
    if (index === -1) return;

    if (applied === previous) {
      this.#intents.splice(index, 1);
      return;
    }

    if (Math.abs(applied - intended) >= SCROLL_WRITE_TOLERANCE_PX) {
      this.#intents[index] = applied;
    }
  }

  classify(observed: number): ScrollWriteKind {
    const kind = this.#classifyIntent(observed);
    for (const listener of this.#listeners) listener(kind, observed);
    return kind;
  }

  #classifyIntent(observed: number): ScrollWriteKind {
    const moved = this.#observed !== observed;
    this.#observed = observed;
    const matched = this.#intents.reduce(
      (best, intent, index) => {
        const distance = Math.abs(observed - intent);
        return distance < best.distance ? { index, distance } : best;
      },
      { index: -1, distance: SCROLL_WRITE_TOLERANCE_PX },
    );
    if (matched.index === -1) {
      if (moved) this.#intents.length = 0;
      return "user";
    }

    this.#intents.splice(0, matched.index + 1);
    return "programmatic";
  }
}

type ScrollIO<TScrollElement extends Element, TItemElement extends Element> = Pick<
  VirtualizerOptions<TScrollElement, TItemElement>,
  "observeElementOffset" | "scrollToFn"
>;

export interface LedgerScrollIOOptions<TScrollElement extends Element, TItemElement extends Element>
  extends ScrollIO<TScrollElement, TItemElement> {
  ledger: ScrollWriteLedger;
  onClamp?: (clamp: ClampedWrite) => void;
  shift?: () => number;
}

const readAxisOffset = (
  element: Element,
  options: { horizontal: boolean; isRtl: boolean },
): number =>
  options.horizontal ? element.scrollLeft * (options.isRtl ? -1 : 1) : element.scrollTop;

interface EndClampOptions {
  element: Element;
  intended: number;
  applied: number;
}

const endClampOf = ({ element, intended, applied }: EndClampOptions): ClampedWrite | null => {
  const reach = element.scrollHeight - element.clientHeight - SCROLL_WRITE_TOLERANCE_PX;
  if (intended - applied < SCROLL_WRITE_TOLERANCE_PX || applied < reach) return null;

  return { intended, applied };
};

interface SettleWriteOptions<TScrollElement extends Element, TItemElement extends Element> {
  ledger: ScrollWriteLedger;
  element: Element;
  instance: Virtualizer<TScrollElement, TItemElement>;
  adjusting: boolean;
  intended: number;
  previous: number;
  onClamp: ((clamp: ClampedWrite) => void) | undefined;
}

const settleWrite = <TScrollElement extends Element, TItemElement extends Element>({
  ledger,
  element,
  instance,
  adjusting,
  intended,
  previous,
  onClamp,
}: SettleWriteOptions<TScrollElement, TItemElement>) => {
  const applied = readAxisOffset(element, instance.options);
  ledger.reconcile({ intended, applied, previous });
  if (onClamp === undefined || !adjusting || instance.options.horizontal) return;

  const clamp = endClampOf({ element, intended, applied });
  if (clamp !== null) onClamp(clamp);
};

export const ledgerScrollIO = <TScrollElement extends Element, TItemElement extends Element>({
  ledger,
  observeElementOffset,
  scrollToFn,
  onClamp,
  shift = () => 0,
}: LedgerScrollIOOptions<TScrollElement, TItemElement>): ScrollIO<
  TScrollElement,
  TItemElement
> => ({
  observeElementOffset: (instance, cb) =>
    observeElementOffset(instance, (offset, isScrolling) => {
      const observed =
        !isScrolling && instance.scrollElement !== null
          ? readAxisOffset(instance.scrollElement, instance.options)
          : offset;
      if (observed !== offset) {
        cb(observed + shift(), false);
        return;
      }

      const kind = ledger.classify(observed);
      cb(observed + shift(), isScrolling && (kind === "user" || instance.isScrolling));
    }),
  scrollToFn: (offset, options, instance) => {
    const element = instance.scrollElement;
    if (element === null) {
      scrollToFn(offset, options, instance);
      return;
    }

    const smooth = options.behavior === "smooth";
    const adjusting = options.adjustments !== undefined && !smooth;
    const shifted = offset - shift();
    const intended = shifted + (options.adjustments ?? 0);
    const previous = readAxisOffset(element, instance.options);
    if (adjusting && ledger.capture(intended - previous)) return;

    ledger.record(intended);
    scrollToFn(shifted, options, instance);
    if (smooth) return;

    settleWrite({ ledger, element, instance, adjusting, intended, previous, onClamp });
  },
});

export interface RecordedScrollToOptions {
  ledger: ScrollWriteLedger;
  element: Element;
  target: number;
}

export const recordedScrollTo = ({ ledger, element, target }: RecordedScrollToOptions) => {
  const previous = element.scrollTop;
  if (target === previous) return;

  ledger.record(target);
  element.scrollTo({ top: target });
  ledger.reconcile({ intended: target, applied: element.scrollTop, previous });
};
