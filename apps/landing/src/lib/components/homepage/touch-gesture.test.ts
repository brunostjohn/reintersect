import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTouchGesture,
  TOUCH_LINGER_MS,
  TOUCH_TAP_MS,
  TOUCH_VELOCITY_MAX,
} from "./touch-gesture";

const clock = { now: 0 };
const cleanup = new Set<() => void>();

beforeEach(() => {
  clock.now = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockImplementation(() => clock.now);
});

afterEach(() => {
  cleanup.forEach((destroy) => {
    destroy();
  });
  cleanup.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

interface PointerInit {
  clientX?: number;
  clientY?: number;
  pointerType?: string;
  pointerId?: number;
  cancelable?: boolean;
}

const pointerEvent = (type: string, init: PointerInit = {}) => {
  const event = new MouseEvent(type, {
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
    bubbles: false,
    cancelable: init.cancelable ?? false,
  });
  Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "touch" });
  Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
  return event;
};

const createHarness = ({ enabled = true }: { enabled?: boolean } = {}) => {
  const element = document.createElement("div");
  document.body.append(element);
  const capture = vi.fn<(pointerId: number) => void>();
  const release = vi.fn<(pointerId: number) => void>();
  Object.assign(element, { setPointerCapture: capture, releasePointerCapture: release });
  const onEngage = vi.fn();
  const onMove = vi.fn();
  const onRelease = vi.fn();
  const gesture = createTouchGesture({
    element,
    enabled: () => enabled,
    onEngage,
    onMove,
    onRelease,
  });
  cleanup.add(gesture.destroy);

  const at = (time: number) => {
    clock.now = time;
  };
  const dispatch = (type: string, init: PointerInit = {}) => {
    const event = pointerEvent(type, init);
    element.dispatchEvent(event);
    return event;
  };

  return { element, gesture, capture, release, onEngage, onMove, onRelease, at, dispatch };
};

describe("touch gesture", () => {
  it("engages, follows, and releases a drag with the finger velocity", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    expect(harness.onEngage).toHaveBeenCalledExactlyOnceWith({ clientX: 10, clientY: 10 });
    expect(harness.capture).toHaveBeenCalledExactlyOnceWith(1);

    harness.at(20);
    harness.dispatch("pointermove", { clientX: 30, clientY: 10 });
    harness.at(40);
    harness.dispatch("pointermove", { clientX: 60, clientY: 14 });
    expect(harness.onMove).toHaveBeenNthCalledWith(1, { clientX: 30, clientY: 10 });
    expect(harness.onMove).toHaveBeenNthCalledWith(2, { clientX: 60, clientY: 14 });

    harness.at(80);
    harness.dispatch("pointerup", { clientX: 140, clientY: 10 });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 130 / 80,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });
    expect(harness.release).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("measures velocity over the recent window only and clamps it", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 0, clientY: 0 });
    harness.at(200);
    harness.dispatch("pointermove", { clientX: 0, clientY: 0 });
    harness.at(210);
    harness.dispatch("pointermove", { clientX: 2000, clientY: -2000 });
    harness.at(220);
    harness.dispatch("pointerup", { clientX: 2000, clientY: -2000 });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: TOUCH_VELOCITY_MAX,
      velocityY: -TOUCH_VELOCITY_MAX,
      tap: false,
      pointerType: "touch",
    });
  });

  it("keeps the flick when the lift repeats the last move's position", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 30, clientY: 0 });
    harness.at(70);
    harness.dispatch("pointermove", { clientX: 75, clientY: 0 });
    harness.at(140);
    harness.dispatch("pointermove", { clientX: 120, clientY: 0 });
    harness.at(210);
    harness.dispatch("pointerup", { clientX: 120, clientY: 0 });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 45 / 70,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });
  });

  it("drops the flick when the finger rested before lifting", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 0, clientY: 0 });
    harness.at(20);
    harness.dispatch("pointermove", { clientX: 100, clientY: 0 });
    harness.at(400);
    harness.dispatch("pointerup", { clientX: 100, clientY: 0 });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 0,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });
  });

  it("classifies a short still touch as a tap and defers the release by the linger", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(TOUCH_TAP_MS);
    harness.dispatch("pointerup", { clientX: 13, clientY: 8 });
    expect(harness.onRelease).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TOUCH_LINGER_MS - 1);
    expect(harness.onRelease).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 0,
      velocityY: 0,
      tap: true,
      pointerType: "touch",
    });
  });

  it("treats a slow or travelling touch as a drag rather than a tap", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(TOUCH_TAP_MS + 1);
    harness.dispatch("pointerup", { clientX: 10, clientY: 10 });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 0,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });

    harness.at(400);
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(450);
    harness.dispatch("pointerup", { clientX: 30, clientY: 10 });
    expect(harness.onRelease).toHaveBeenLastCalledWith({
      velocityX: 20 / 50,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });
  });

  it("ignores mouse pointers, disabled surfaces, and a second finger", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { pointerType: "mouse" });
    expect(harness.onEngage).not.toHaveBeenCalled();

    harness.dispatch("pointerdown", { clientX: 5, clientY: 5, pointerId: 1 });
    harness.dispatch("pointerdown", { clientX: 50, clientY: 50, pointerId: 2 });
    harness.dispatch("pointermove", { clientX: 60, clientY: 60, pointerId: 2 });
    harness.dispatch("pointerup", { clientX: 60, clientY: 60, pointerId: 2 });
    expect(harness.onEngage).toHaveBeenCalledTimes(1);
    expect(harness.onMove).not.toHaveBeenCalled();
    expect(harness.onRelease).not.toHaveBeenCalled();

    harness.at(300);
    harness.dispatch("pointerup", { clientX: 5, clientY: 5, pointerId: 1 });
    expect(harness.onRelease).toHaveBeenCalledTimes(1);

    const disabled = createHarness({ enabled: false });
    disabled.dispatch("pointerdown", { pointerType: "pen" });
    expect(disabled.onEngage).not.toHaveBeenCalled();
  });

  it("accepts a pen like a finger and reports it on release", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 1, clientY: 2, pointerType: "pen" });
    expect(harness.onEngage).toHaveBeenCalledExactlyOnceWith({ clientX: 1, clientY: 2 });

    harness.at(300);
    harness.dispatch("pointerup", { clientX: 1, clientY: 2, pointerType: "pen" });
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 0,
      velocityY: 0,
      tap: false,
      pointerType: "pen",
    });
  });

  it("releases without velocity when the browser cancels the gesture for a scroll", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(30);
    harness.dispatch("pointermove", { clientX: 10, clientY: 60 });
    harness.dispatch("pointercancel");
    harness.dispatch("lostpointercapture");
    expect(harness.onRelease).toHaveBeenCalledExactlyOnceWith({
      velocityX: 0,
      velocityY: 0,
      tap: false,
      pointerType: "touch",
    });
  });

  it("does not release twice when capture is lost after a lift", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(300);
    harness.dispatch("pointerup", { clientX: 40, clientY: 10 });
    harness.dispatch("lostpointercapture");
    expect(harness.onRelease).toHaveBeenCalledTimes(1);
  });

  it("never prevents the default of a touch it handles", () => {
    const harness = createHarness();
    const down = harness.dispatch("pointerdown", { cancelable: true });
    const move = harness.dispatch("pointermove", { clientX: 4, cancelable: true });
    const up = harness.dispatch("pointerup", { clientX: 4, cancelable: true });
    expect([down, move, up].map((event) => event.defaultPrevented)).toEqual([false, false, false]);
  });

  it("drops the pending tap release and every listener on destroy", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(50);
    harness.dispatch("pointerup", { clientX: 10, clientY: 10 });
    harness.gesture.destroy();
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(harness.onRelease).not.toHaveBeenCalled();

    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    expect(harness.onEngage).toHaveBeenCalledTimes(1);
  });

  it("lets a new touch cancel a lingering tap", () => {
    const harness = createHarness();
    harness.dispatch("pointerdown", { clientX: 10, clientY: 10 });
    harness.at(50);
    harness.dispatch("pointerup", { clientX: 10, clientY: 10 });
    harness.at(100);
    harness.dispatch("pointerdown", { clientX: 20, clientY: 20 });
    vi.advanceTimersByTime(TOUCH_LINGER_MS);
    expect(harness.onRelease).not.toHaveBeenCalled();
    expect(harness.onEngage).toHaveBeenCalledTimes(2);
  });
});
