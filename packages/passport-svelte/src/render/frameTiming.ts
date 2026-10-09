const FRAME_WINDOW = 20;

const CONTINUOUS_GAP_MS = 100;

interface TimingSlot {
  last: number;
  at: number;
  filled: number;
}

export const createFrameTiming = () => {
  const intervals = new Float32Array(FRAME_WINDOW);
  const slot: TimingSlot = { last: Number.NEGATIVE_INFINITY, at: 0, filled: 0 };

  return {
    record: (nowMs: number) => {
      const interval = nowMs - slot.last;

      slot.last = nowMs;

      if (interval > CONTINUOUS_GAP_MS) return;

      intervals[slot.at] = interval;
      slot.at = (slot.at + 1) % FRAME_WINDOW;
      slot.filled = Math.min(FRAME_WINDOW, slot.filled + 1);
    },
    full: () => slot.filled === FRAME_WINDOW,
    meanMs: () =>
      slot.filled === 0
        ? 0
        : intervals.subarray(0, slot.filled).reduce((total, interval) => total + interval, 0) /
          slot.filled,
    reset: () => {
      slot.at = 0;
      slot.filled = 0;
    },
  };
};
