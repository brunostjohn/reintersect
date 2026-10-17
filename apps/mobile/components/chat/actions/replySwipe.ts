const THRESHOLD_PX = 56;
const MAX_PX = 72;
const RESISTANCE = 0.3;
const OVERFLOW_PX = MAX_PX - THRESHOLD_PX;

export interface ReplySwipeOffsetOptions {
  readonly pull: number;
  readonly reduceMotion: boolean;
}

export const replySwipeOffset = ({ pull, reduceMotion }: ReplySwipeOffsetOptions) => {
  "worklet";
  const distance = Math.max(pull, 0);

  if (distance <= THRESHOLD_PX) return distance;
  if (reduceMotion) return THRESHOLD_PX;

  return (
    THRESHOLD_PX +
    OVERFLOW_PX * (1 - 1 / (((distance - THRESHOLD_PX) * RESISTANCE) / OVERFLOW_PX + 1))
  );
};

export const replySwipeArmed = (pull: number) => {
  "worklet";
  return pull >= THRESHOLD_PX;
};

export const replySwipeProgress = (offset: number) => {
  "worklet";
  return Math.min(Math.max(offset / THRESHOLD_PX, 0), 1);
};
