import {
  makeMutable,
  ReduceMotion,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

export const BAR_GLASS_DISSOLVE_MS = 200;
export const BAR_LEAVE_MS = 220;
export const BAR_PARK_OFFSET = 10_000;
export const BAR_CANCEL_HOLD_MS = 120;
export const BAR_GLASS_RESTORE_MS = BAR_LEAVE_MS + 60;

const RESTORE_AFTER_PARK_MS = 34;
const INSTANT = { duration: 0, reduceMotion: ReduceMotion.Never };

export const createBarMotion = () => ({ shift: makeMutable(0), presence: makeMutable(1) });

export type BarMotion = ReturnType<typeof createBarMotion>;

export const leaveBar = ({ shift, presence }: BarMotion) => {
  presence.set(
    withSequence(
      ReduceMotion.Never,
      withTiming(0, INSTANT),
      withDelay(BAR_LEAVE_MS + RESTORE_AFTER_PARK_MS, withTiming(1, INSTANT), ReduceMotion.Never),
    ),
  );
  shift.set(withDelay(BAR_LEAVE_MS, withTiming(1, INSTANT), ReduceMotion.Never));
};

export const returnBar = ({ shift, presence }: BarMotion) => {
  shift.set(0);
  presence.set(1);
};
