export const MATERIALISE_MS = 420;
export const DISSOLVE_MS = 140;
export const MATERIALISE_FROM_SCALE = 0.94;
export const MATERIALISE_BLUR_PX = 4;
export const MATERIALISE_STEP_MS = 120;
export const MATERIALISE_SPREAD_MS = 720;
export const ARRIVAL_REDUCED_MOTION_MS = 120;

export const ARRIVAL_EASE = [0.23, 1, 0.32, 1] as const;

export interface ArrivalSlot {
  readonly batch: { size: number };
  readonly index: number;
}

const arrivals = { batch: { size: 0 } };

export const joinArrivals = () => {
  const { batch } = arrivals;
  const index = batch.size;
  batch.size += 1;

  if (index === 0) queueMicrotask(() => (arrivals.batch = { size: 0 }));

  return { batch, index };
};

export const staggerDelay = ({ batch, index }: ArrivalSlot) =>
  index * Math.min(MATERIALISE_STEP_MS, MATERIALISE_SPREAD_MS / Math.max(1, batch.size - 1));
