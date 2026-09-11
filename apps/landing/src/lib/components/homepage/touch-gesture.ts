import type {
  TouchGestureController,
  TouchGestureOptions,
  TouchGesturePoint,
  TouchGestureRelease,
  TouchPointerType,
} from "./types";

export const TOUCH_TAP_MS = 250;
export const TOUCH_TAP_SLOP = 8;
export const TOUCH_LINGER_MS = 600;
export const TOUCH_VELOCITY_WINDOW_MS = 100;
export const TOUCH_VELOCITY_STALE_MS = 250;
export const TOUCH_VELOCITY_MAX = 3;
export const TOUCH_SAMPLE_LIMIT = 12;

interface TouchSample extends TouchGesturePoint {
  time: number;
}

const STILL = { velocityX: 0, velocityY: 0 };

const touchPointerType = (event: PointerEvent): TouchPointerType | null =>
  event.pointerType === "touch" || event.pointerType === "pen" ? event.pointerType : null;

const clampVelocity = (value: number) =>
  Math.max(-TOUCH_VELOCITY_MAX, Math.min(TOUCH_VELOCITY_MAX, value));

interface VelocityOptions {
  samples: readonly TouchSample[];
  now: number;
}

const velocityOf = ({
  samples,
  now,
}: VelocityOptions): Pick<TouchGestureRelease, "velocityX" | "velocityY"> => {
  const latest = samples[samples.length - 1];
  if (!latest || now - latest.time > TOUCH_VELOCITY_STALE_MS) return STILL;

  const oldest = samples.find((sample) => latest.time - sample.time <= TOUCH_VELOCITY_WINDOW_MS);
  if (!oldest || oldest === latest) return STILL;

  const elapsed = Math.max(latest.time - oldest.time, 1);

  return {
    velocityX: clampVelocity((latest.clientX - oldest.clientX) / elapsed),
    velocityY: clampVelocity((latest.clientY - oldest.clientY) / elapsed),
  };
};

export const createTouchGesture = ({
  element,
  enabled,
  onEngage,
  onMove,
  onRelease,
}: TouchGestureOptions): TouchGestureController => {
  const runtime = {
    pointerId: null as number | null,
    pointerType: "touch" as TouchPointerType,
    startedAt: 0,
    start: { clientX: 0, clientY: 0 } as TouchGesturePoint,
    samples: [] as TouchSample[],
    linger: 0,
  };

  const clearLinger = () => {
    window.clearTimeout(runtime.linger);
    runtime.linger = 0;
  };

  const record = (event: PointerEvent) => {
    runtime.samples = [
      ...runtime.samples.slice(1 - TOUCH_SAMPLE_LIMIT),
      { clientX: event.clientX, clientY: event.clientY, time: performance.now() },
    ];
  };

  const travelled = (event: PointerEvent) => {
    const latest = runtime.samples[runtime.samples.length - 1];

    return !latest || latest.clientX !== event.clientX || latest.clientY !== event.clientY;
  };

  const capturePointer = (pointerId: number) => {
    try {
      element.setPointerCapture(pointerId);
    } catch {
      return;
    }
  };

  const end = () => {
    const { pointerId } = runtime;
    runtime.pointerId = null;
    runtime.samples = [];
    if (pointerId === null) return;

    try {
      element.releasePointerCapture(pointerId);
    } catch {
      return;
    }
  };

  const handleDown = (event: PointerEvent) => {
    const pointerType = touchPointerType(event);
    if (runtime.pointerId !== null || pointerType === null || !enabled()) return;

    clearLinger();
    runtime.pointerId = event.pointerId;
    runtime.pointerType = pointerType;
    runtime.startedAt = performance.now();
    runtime.start = { clientX: event.clientX, clientY: event.clientY };
    runtime.samples = [];
    record(event);
    capturePointer(event.pointerId);
    onEngage({ clientX: event.clientX, clientY: event.clientY });
  };

  const handleMove = (event: PointerEvent) => {
    if (event.pointerId !== runtime.pointerId) return;

    record(event);
    onMove({ clientX: event.clientX, clientY: event.clientY });
  };

  const handleUp = (event: PointerEvent) => {
    if (event.pointerId !== runtime.pointerId) return;

    if (travelled(event)) record(event);
    const now = performance.now();
    const distance = Math.hypot(
      event.clientX - runtime.start.clientX,
      event.clientY - runtime.start.clientY,
    );
    const tap = now - runtime.startedAt <= TOUCH_TAP_MS && distance <= TOUCH_TAP_SLOP;
    const velocity = velocityOf({ samples: runtime.samples, now });
    const { pointerType } = runtime;
    end();
    if (tap) {
      runtime.linger = window.setTimeout(() => {
        runtime.linger = 0;
        onRelease({ ...STILL, tap: true, pointerType });
      }, TOUCH_LINGER_MS);
      return;
    }

    onRelease({ ...velocity, tap: false, pointerType });
  };

  const handleCancel = (event: PointerEvent) => {
    if (event.pointerId !== runtime.pointerId) return;

    const { pointerType } = runtime;
    end();
    onRelease({ ...STILL, tap: false, pointerType });
  };

  element.addEventListener("pointerdown", handleDown, { passive: true });
  element.addEventListener("pointermove", handleMove, { passive: true });
  element.addEventListener("pointerup", handleUp, { passive: true });
  element.addEventListener("pointercancel", handleCancel, { passive: true });
  element.addEventListener("lostpointercapture", handleCancel, { passive: true });

  return {
    destroy: () => {
      clearLinger();
      end();
      element.removeEventListener("pointerdown", handleDown);
      element.removeEventListener("pointermove", handleMove);
      element.removeEventListener("pointerup", handleUp);
      element.removeEventListener("pointercancel", handleCancel);
      element.removeEventListener("lostpointercapture", handleCancel);
    },
  };
};
