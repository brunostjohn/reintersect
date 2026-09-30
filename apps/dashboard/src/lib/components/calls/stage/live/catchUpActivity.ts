export const CATCH_UP_ACTIVE_MS = 20_000;

export const CATCH_UP_MOVE_GAP_MS = 1000;

export interface CatchUpActivity {
  readonly activeMs: number;
  readonly lastMoveMs: number | null;
}

export const CATCH_UP_IDLE: CatchUpActivity = { activeMs: 0, lastMoveMs: null };

export const recordMove = ({ activeMs, lastMoveMs }: CatchUpActivity, nowMs: number) => {
  const gap = lastMoveMs === null ? Number.POSITIVE_INFINITY : nowMs - lastMoveMs;
  const counted = gap >= 0 && gap <= CATCH_UP_MOVE_GAP_MS ? gap : 0;

  return { activeMs: activeMs + counted, lastMoveMs: nowMs };
};

export const activityDone = ({ activeMs }: CatchUpActivity) => activeMs >= CATCH_UP_ACTIVE_MS;
