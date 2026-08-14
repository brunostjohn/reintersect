import type { RunesVirtualizer, VirtualKey } from "./virtualizer.svelte";
import { recordedScrollTo, type ScrollWriteLedger } from "./scrollWriteLedger";

interface PrependAnchor {
  key: VirtualKey;
  index: number;
  count: number;
  delta: number;
}

const MAX_ANCHOR_CANDIDATES = 4;

export interface WithPrependAnchorOptions<
  TScrollElement extends Element,
  TItemElement extends Element,
> {
  virtualizer: RunesVirtualizer<TScrollElement, TItemElement>;
  ledger: ScrollWriteLedger;
  mutate: () => void;
}

const captureAnchors = <TScrollElement extends Element, TItemElement extends Element>(
  virtualizer: RunesVirtualizer<TScrollElement, TItemElement>,
): PrependAnchor[] => {
  const element = virtualizer.scrollElement;
  if (element === null) return [];

  const { scrollTop: offset } = element;
  const { count } = virtualizer;
  return virtualizer.items
    .filter((candidate) => candidate.end > offset)
    .slice(0, MAX_ANCHOR_CANDIDATES)
    .map((item) => ({
      key: item.key,
      index: item.index,
      count,
      delta: offset - item.start,
    }));
};

interface ResolveIndexOptions<TScrollElement extends Element, TItemElement extends Element> {
  virtualizer: RunesVirtualizer<TScrollElement, TItemElement>;
  key: VirtualKey;
  hint: number;
}

const resolveIndex = <TScrollElement extends Element, TItemElement extends Element>({
  virtualizer,
  key,
  hint,
}: ResolveIndexOptions<TScrollElement, TItemElement>): number | null => {
  const { count } = virtualizer;
  if (hint >= 0 && hint < count && virtualizer.keyOf(hint) === key) return hint;

  const scanned = Array.from({ length: count }, (_, index) => index).find(
    (index) => virtualizer.keyOf(index) === key,
  );
  return scanned ?? null;
};

interface RestoreAnchorOptions<TScrollElement extends Element, TItemElement extends Element> {
  virtualizer: RunesVirtualizer<TScrollElement, TItemElement>;
  ledger: ScrollWriteLedger;
  anchor: PrependAnchor;
}

const restoreAnchor = <TScrollElement extends Element, TItemElement extends Element>({
  virtualizer,
  ledger,
  anchor,
}: RestoreAnchorOptions<TScrollElement, TItemElement>) => {
  const element = virtualizer.scrollElement;
  if (element === null) return true;

  const hint = anchor.index + (virtualizer.count - anchor.count);
  const index = resolveIndex({ virtualizer, key: anchor.key, hint });
  if (index === null) return false;

  const start = virtualizer.startOfIndex(index);
  if (start === null) return false;

  const target = Math.max(0, start + anchor.delta);
  const delta = target - element.scrollTop;
  if (delta === 0 || ledger.capture(delta)) return true;

  recordedScrollTo({ ledger, element, target });
  return true;
};

export const withPrependAnchor = <TScrollElement extends Element, TItemElement extends Element>({
  virtualizer,
  ledger,
  mutate,
}: WithPrependAnchorOptions<TScrollElement, TItemElement>) => {
  const anchors = captureAnchors(virtualizer);
  if (anchors.length === 0) {
    mutate();
    return;
  }

  const release = virtualizer.suppressSizeAdjustments();
  try {
    mutate();
    anchors.some((anchor) => restoreAnchor({ virtualizer, ledger, anchor }));
  } finally {
    release();
  }
};
