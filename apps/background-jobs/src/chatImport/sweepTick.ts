import { Duration } from "effect";

export const SWEEP_BATCH_SIZE = 100;

export const CHAT_IMPORT_TRACK_STALL_GRACE = Duration.minutes(30);

const RESTART_BUCKET = Duration.hours(1);

export interface SweepTick {
  readonly nowMs: number;
  readonly hourBucket: number;
  readonly restartKey: string;
}

export const sweepTick = (nowMs: number) => {
  const hourBucket = Math.floor(nowMs / Duration.toMillis(RESTART_BUCKET));

  return { nowMs, hourBucket, restartKey: `sweep-${hourBucket}` };
};

export const staleBefore = ({ nowMs }: SweepTick, grace: Duration.Duration) =>
  new Date(nowMs - Duration.toMillis(grace));
