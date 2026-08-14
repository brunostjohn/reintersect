import type { VirtualizerOptions } from "@tanstack/virtual-core";

const TOLERANCE_PX = 1.5;
const MAX_RECORDS = 8;

export type ScrollWriteKind = "programmatic" | "user";

export type LedgerListener = (kind: ScrollWriteKind, offset: number) => void;

export type WriteCapture = (delta: number) => boolean;

export interface ReconcileWriteOptions {
  intended: number;
  applied: number;
  previous: number;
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

    if (Math.abs(applied - intended) >= TOLERANCE_PX) {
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
      { index: -1, distance: TOLERANCE_PX },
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
}

const readAxisOffset = (
  element: Element,
  options: { horizontal: boolean; isRtl: boolean },
): number =>
  options.horizontal ? element.scrollLeft * (options.isRtl ? -1 : 1) : element.scrollTop;

export const ledgerScrollIO = <TScrollElement extends Element, TItemElement extends Element>({
  ledger,
  observeElementOffset,
  scrollToFn,
}: LedgerScrollIOOptions<TScrollElement, TItemElement>): ScrollIO<
  TScrollElement,
  TItemElement
> => ({
  observeElementOffset: (instance, cb) =>
    observeElementOffset(instance, (offset, isScrolling) => {
      const kind = ledger.classify(offset);
      cb(offset, isScrolling && (kind === "user" || instance.isScrolling));
    }),
  scrollToFn: (offset, options, instance) => {
    const element = instance.scrollElement;
    if (element === null) {
      scrollToFn(offset, options, instance);
      return;
    }

    const intended = offset + (options.adjustments ?? 0);
    const previous = readAxisOffset(element, instance.options);
    if (options.behavior !== "smooth" && ledger.capture(intended - previous)) return;

    ledger.record(intended);
    scrollToFn(offset, options, instance);
    if (options.behavior !== "smooth") {
      ledger.reconcile({
        intended,
        applied: readAxisOffset(element, instance.options),
        previous,
      });
    }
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
