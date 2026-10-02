import type { SensorEvent } from "./types";
import { describe, expect, test, vi } from "vitest";
import {
  createDom,
  fireDomScroll,
  fireKey,
  firePointerDown,
  firePointerUp,
  fireScrollEnd,
  fireTouchCancel,
  fireTouchEnd,
  fireTouchStart,
  fireWheel,
} from "#__test__/harness.svelte";
import { InputSensors, type InputSensorsOptions } from "./inputSensors.svelte";

function attachSensors(options: InputSensorsOptions = {}) {
  const dom = createDom();
  const sensors = new InputSensors(options);
  const events: SensorEvent[] = [];
  const unsubscribe = sensors.subscribe((event) => events.push(event));
  const detach = sensors.attach(dom.element);
  return {
    dom,
    sensors,
    events,
    detach: () => {
      unsubscribe();
      detach();
    },
  };
}

describe("InputSensors", () => {
  test("classifies wheel, scroll keys, and gutter pointerdowns", () => {
    const { dom, sensors, events, detach } = attachSensors();
    fireWheel(dom.element);

    expect(sensors.kind).toBe("wheel");
    expect(sensors.settled).toBe(false);
    expect(events).toEqual([{ type: "input", kind: "wheel", momentum: false }]);

    const child = document.createElement("button");
    dom.sizer.appendChild(child);
    fireKey(child, "PageDown");

    expect(sensors.kind).toBe("keys");

    fireKey(child, "a");

    expect(events.length).toBe(2);

    firePointerDown(dom.element, 100);

    expect(sensors.kind).toBe("keys");

    firePointerDown(dom.element, 310);

    expect(sensors.kind).toBe("trackDrag");
    expect(events.length).toBe(3);
    detach();
  });

  test("a tap settles at touchend and a fling opens a momentum window until quiet", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors();
      fireTouchStart(dom.element);
      fireTouchEnd(dom.element);

      expect(sensors.settled).toBe(true);
      expect(sensors.kind).toBeNull();
      expect(events).toEqual([
        { type: "input", kind: "touch", momentum: false },
        { type: "settle" },
      ]);

      fireTouchStart(dom.element);
      fireDomScroll(dom.element);
      fireTouchEnd(dom.element);

      expect(sensors.momentum).toBe(true);
      expect(sensors.settled).toBe(false);

      fireDomScroll(dom.element);

      expect(events.at(-1)).toEqual({ type: "input", kind: "touch", momentum: true });

      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(true);
      expect(sensors.momentum).toBe(false);
      expect(events.at(-1)).toEqual({ type: "settle" });
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a cancelled touch ends like a lifted one, so a callout never strands the finger", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors({ motionQuietMs: 1000 });
      fireTouchStart(dom.element);
      fireTouchCancel(dom.element);

      expect(sensors.settled).toBe(true);
      expect(events).toEqual([
        { type: "input", kind: "touch", momentum: false },
        { type: "settle" },
      ]);

      fireTouchStart(dom.element);
      fireDomScroll(dom.element);
      fireTouchCancel(dom.element);

      expect(sensors.momentum).toBe(true);

      fireScrollEnd(dom.element);

      expect(sensors.settled).toBe(true);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a drag held past the quiet window settles at touchend, not before", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, detach } = attachSensors();
      fireTouchStart(dom.element);
      fireDomScroll(dom.element);
      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(false);

      fireTouchEnd(dom.element);

      expect(sensors.settled).toBe(true);
      expect(sensors.momentum).toBe(false);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a held pointer that scrolls promotes to trackDrag, covering overlay thumbs", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors();
      firePointerDown(dom.element, 100);

      expect(sensors.kind).toBeNull();

      fireDomScroll(dom.element);

      expect(sensors.kind).toBe("trackDrag");

      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(false);

      firePointerUp(dom.element);

      expect(sensors.settled).toBe(true);
      expect(events.at(-1)).toEqual({ type: "settle" });
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("touch pointerdowns never arm the trackDrag promotion", () => {
    const { dom, sensors, detach } = attachSensors();
    dom.element.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 310, pointerType: "touch", bubbles: true }),
    );
    fireTouchStart(dom.element);
    fireDomScroll(dom.element);

    expect(sensors.kind).toBe("touch");
    detach();
  });

  test("rtl flips the scrollbar gutter to the left edge", () => {
    const { dom, sensors, detach } = attachSensors();
    dom.element.style.direction = "rtl";
    firePointerDown(dom.element, 310);

    expect(sensors.kind).toBeNull();

    firePointerDown(dom.element, 8);

    expect(sensors.kind).toBe("trackDrag");

    firePointerUp(dom.element);

    expect(sensors.settled).toBe(true);
    detach();
  });

  test("a track drag suppresses settle until pointerup", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors();
      firePointerDown(dom.element, 305);
      fireDomScroll(dom.element);
      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(false);
      expect(sensors.kind).toBe("trackDrag");

      firePointerUp(dom.element);

      expect(sensors.settled).toBe(true);
      expect(events.at(-1)).toEqual({ type: "settle" });

      firePointerDown(dom.element, 305);
      fireDomScroll(dom.element);
      firePointerUp(dom.element);

      expect(sensors.settled).toBe(false);

      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(true);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("scrollend settles a wheel gesture and detach resets everything", () => {
    const { dom, sensors, events, detach } = attachSensors();
    fireWheel(dom.element);
    fireDomScroll(dom.element);
    fireScrollEnd(dom.element);

    expect(sensors.settled).toBe(true);
    expect(sensors.kind).toBeNull();
    expect(events.at(-1)).toEqual({ type: "settle" });

    detach();
    fireWheel(dom.element);

    expect(sensors.kind).toBeNull();
    expect(events.length).toBe(2);
  });

  test("a motion quiet keeps a fling open across long scroll gaps until scrollend", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors({ motionQuietMs: 1000 });
      fireTouchStart(dom.element);
      fireDomScroll(dom.element);
      fireTouchEnd(dom.element);
      vi.advanceTimersByTime(300);
      fireDomScroll(dom.element);
      vi.advanceTimersByTime(300);

      expect(sensors.settled).toBe(false);
      expect(sensors.momentum).toBe(true);

      fireScrollEnd(dom.element);
      fireScrollEnd(dom.element);

      expect(sensors.settled).toBe(true);
      expect(events.filter((event) => event.type === "settle")).toEqual([{ type: "settle" }]);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("the motion quiet is the fallback for a fling or an unattributed scroll", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, events, detach } = attachSensors({ motionQuietMs: 1000 });
      fireTouchStart(dom.element);
      fireDomScroll(dom.element);
      fireTouchEnd(dom.element);
      vi.advanceTimersByTime(999);

      expect(sensors.settled).toBe(false);

      vi.advanceTimersByTime(1);

      expect(sensors.settled).toBe(true);
      expect(events.at(-1)).toEqual({ type: "settle" });

      fireDomScroll(dom.element);
      vi.advanceTimersByTime(999);

      expect(sensors.settled).toBe(false);

      vi.advanceTimersByTime(1);

      expect(sensors.settled).toBe(true);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });

  test("wheel, keys, and track drags keep the short settle quiet under a motion quiet", () => {
    vi.useFakeTimers();
    try {
      const { dom, sensors, detach } = attachSensors({ motionQuietMs: 1000 });
      fireWheel(dom.element);
      fireDomScroll(dom.element);
      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(true);

      const child = document.createElement("button");
      dom.sizer.appendChild(child);
      fireKey(child, "PageDown");
      fireDomScroll(dom.element);
      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(true);

      firePointerDown(dom.element, 305);
      fireDomScroll(dom.element);
      firePointerUp(dom.element);
      vi.advanceTimersByTime(150);

      expect(sensors.settled).toBe(true);
      detach();
    } finally {
      vi.useRealTimers();
    }
  });
});
