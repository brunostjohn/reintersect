import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PANE_CLOSE_MS,
  PANE_MOTION_SLACK_MS,
  PANE_OPEN_MS,
  PaneMotion,
  paneGroupContentWidth,
} from "./paneMotion.svelte";

const reducedMotion = vi.hoisted(() => ({ current: false }));

vi.mock("svelte/motion", () => ({ prefersReducedMotion: reducedMotion }));

const transitionEnd = (propertyName: string, target: HTMLElement) => {
  const event = new Event("transitionend") as TransitionEvent;
  Object.defineProperties(event, {
    propertyName: { value: propertyName },
    target: { value: target },
  });
  return event;
};

const paneElement = (width = 0) => {
  const element = document.createElement("div");
  element.setAttribute("data-pane", "");
  element.getBoundingClientRect = () => DOMRect.fromRect({ width });
  return element;
};

describe("PaneMotion", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    reducedMotion.current = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("clamps the content width until the pane's flex-grow transition ends", () => {
    const motion = new PaneMotion();

    motion.start("open", 480);
    expect(motion.direction).toBe("open");
    expect(motion.contentWidth).toBe(480);

    motion.ontransitionend(transitionEnd("opacity", paneElement()));
    motion.ontransitionend(transitionEnd("flex-grow", document.createElement("aside")));
    expect(motion.contentWidth).toBe(480);

    motion.ontransitionend(transitionEnd("flex-grow", paneElement()));
    expect(motion.direction).toBeUndefined();
    expect(motion.contentWidth).toBeUndefined();
  });

  it("clears itself after the duration when no transitionend arrives", () => {
    const motion = new PaneMotion();

    motion.start("close", 360);
    vi.advanceTimersByTime(PANE_CLOSE_MS + PANE_MOTION_SLACK_MS - 1);
    expect(motion.contentWidth).toBe(360);

    vi.advanceTimersByTime(1);
    expect(motion.direction).toBeUndefined();
    expect(motion.contentWidth).toBeUndefined();
  });

  it("retargets an interrupted toggle and restarts the fallback", () => {
    const motion = new PaneMotion();

    motion.start("close", 360);
    vi.advanceTimersByTime(PANE_CLOSE_MS - 20);
    motion.start("open", 400);
    vi.advanceTimersByTime(PANE_OPEN_MS);
    expect(motion.direction).toBe("open");
    expect(motion.contentWidth).toBe(400);

    vi.advanceTimersByTime(PANE_MOTION_SLACK_MS);
    expect(motion.direction).toBeUndefined();
  });

  it("keeps an in-flight toggle when rescoped to the same key", () => {
    const motion = new PaneMotion();

    expect(motion.rescope("conversation_a")).toBe(true);

    motion.start("open", 480);

    expect(motion.rescope("conversation_a")).toBe(false);
    expect(motion.direction).toBe("open");
    expect(motion.contentWidth).toBe(480);
  });

  it("finishes an in-flight toggle when rescoped to another key", () => {
    const motion = new PaneMotion();

    motion.rescope("conversation_a");
    motion.start("close", 360);

    expect(motion.rescope("conversation_b")).toBe(true);
    expect(motion.direction).toBeUndefined();
    expect(motion.contentWidth).toBeUndefined();

    vi.advanceTimersByTime(PANE_CLOSE_MS + PANE_MOTION_SLACK_MS);
    expect(motion.direction).toBeUndefined();
  });

  it("stays instant under reduced motion", () => {
    reducedMotion.current = true;
    const motion = new PaneMotion();

    motion.start("open", 480);
    expect(motion.direction).toBeUndefined();
    expect(motion.contentWidth).toBeUndefined();
  });

  it("sums the widths of the group's panes, skipping the resizer", () => {
    const group = document.createElement("div");
    const resizer = document.createElement("div");
    resizer.setAttribute("data-pane-resizer", "");
    resizer.getBoundingClientRect = () => DOMRect.fromRect({ width: 1 });
    const panelPane = paneElement(300);
    group.append(paneElement(700), resizer, panelPane);

    expect(paneGroupContentWidth(panelPane)).toBe(1000);
  });
});
