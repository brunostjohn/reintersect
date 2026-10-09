import type { SafariGestureStepOptions, WheelAction, WheelActionOptions } from "./types";
import { Match } from "effect";

const LINE_PX = 16;

const PINCH_RATE = 0.01;

const MOUSE_WHEEL_RATE = 0.0018;

const MOUSE_NOTCH_MIN_PX = 100;

const DELTA_MODE_LINE = 1;

const IGNORE = { kind: "ignore" } as const;

const GESTURE_IDLE = { scale: null, factor: null } as const;

const looksLikeMouseWheel = ({ deltaX, deltaY, deltaMode }: WheelActionOptions) =>
  deltaMode === DELTA_MODE_LINE ||
  (deltaX === 0 && Math.abs(deltaY) >= MOUSE_NOTCH_MIN_PX && Number.isInteger(deltaY));

export const wheelAction = (input: WheelActionOptions) => {
  const unit = [1, LINE_PX, input.viewportH][input.deltaMode] ?? 1;
  const dx = input.deltaX * unit;
  const dy = input.deltaY * unit;

  if (input.ctrlKey && input.safariGesture) return IGNORE satisfies WheelAction;

  if (input.ctrlKey) {
    return { kind: "pinch", factor: Math.exp(-dy * PINCH_RATE) } satisfies WheelAction;
  }

  if (looksLikeMouseWheel(input)) {
    return { kind: "zoom", factor: Math.exp(-dy * MOUSE_WHEEL_RATE) } satisfies WheelAction;
  }

  return { kind: "pan", dx, dy } satisfies WheelAction;
};

export const safariGestureStep = ({ phase, previous, scale }: SafariGestureStepOptions) =>
  Match.value(phase).pipe(
    Match.when("start", () => ({ scale: 1, factor: null })),
    Match.when("change", () =>
      previous === null ? GESTURE_IDLE : { scale, factor: scale / previous },
    ),
    Match.when("end", () => GESTURE_IDLE),
    Match.exhaustive,
  );
