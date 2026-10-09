const ITEM_SPAN = 2 ** 21;

export const ALPHA_STEPS = 64;

const INITIAL_CAPACITY = 256;

export interface KeyedRun {
  readonly key: number;
  readonly items: Float64Array;
}

interface KeyedRunsSlot {
  packed: Float64Array;
  size: number;
}

export const runItem = (packed: number) => packed % ITEM_SPAN;

export const alphaStep = (alpha: number) =>
  alpha <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, alpha) * ALPHA_STEPS));

const runKey = (packed: number) => Math.floor(packed / ITEM_SPAN);

export const createKeyedRuns = () => {
  const slot: KeyedRunsSlot = { packed: new Float64Array(INITIAL_CAPACITY), size: 0 };

  const add = (key: number, item: number) => {
    if (slot.size === slot.packed.length) {
      const grown = new Float64Array(slot.packed.length * 2);

      grown.set(slot.packed);
      slot.packed = grown;
    }

    slot.packed[slot.size] = key * ITEM_SPAN + item;
    slot.size += 1;
  };

  const drain = () => {
    const sorted = slot.packed.subarray(0, slot.size).sort();
    const starts: number[] = [];

    for (const at of sorted.keys()) {
      if (at === 0 || runKey(sorted[at]) !== runKey(sorted[at - 1])) starts.push(at);
    }

    slot.size = 0;

    return starts.map(
      (start, at): KeyedRun => ({
        key: runKey(sorted[start]),
        items: sorted.subarray(start, starts[at + 1] ?? sorted.length),
      }),
    );
  };

  return { add, drain };
};
