import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BorderBeamTest from "./BorderBeam.test.svelte";

afterEach(cleanup);

const beamRoot = () => {
  const root = screen.getByTestId("beam-child").parentElement;

  if (!root) throw new Error("beam root missing");

  return root;
};

// jsdom builds AnimationEvent without honouring an animationName in its init dict,
// so the event carries the name as an own property instead.
const fireAnimationEnd = (root: Element, animationName: string) => {
  const event = new Event("animationend", { bubbles: true });
  Object.defineProperty(event, "animationName", { value: animationName });

  return fireEvent(root, event);
};

const beamStyleSheets = () =>
  [...document.head.querySelectorAll("style")].filter((style) =>
    style.textContent?.includes("data-beam"),
  );

describe("BorderBeam", () => {
  it("wraps the children and adds the bloom layer", () => {
    render(BorderBeamTest);

    const root = beamRoot();
    expect(root.getAttribute("data-beam")).toBeTruthy();
    expect(root.querySelector("[data-beam-bloom]")).toBeInstanceOf(HTMLElement);
  });

  it("injects one instance stylesheet and takes it away on unmount", () => {
    const { unmount } = render(BorderBeamTest);

    const id = beamRoot().getAttribute("data-beam");
    const injected = beamStyleSheets();
    expect(injected).toHaveLength(1);
    expect(injected[0]?.textContent).toContain(`[data-beam="${id}"]`);

    unmount();
    expect(beamStyleSheets()).toHaveLength(0);
  });

  it("carries the clamped strength as a custom property", () => {
    render(BorderBeamTest);

    expect(beamRoot().style.getPropertyValue("--beam-strength")).toBe("1");
  });

  it("fades out before it stops painting", async () => {
    const onDeactivate = vi.fn();
    const { rerender } = render(BorderBeamTest, { active: true, onDeactivate });

    const root = beamRoot();
    expect(root.hasAttribute("data-active")).toBe(true);

    await rerender({ active: false, onDeactivate });
    expect(root.hasAttribute("data-fading")).toBe(true);
    expect(root.hasAttribute("data-active")).toBe(false);
    expect(onDeactivate).not.toHaveBeenCalled();

    await fireAnimationEnd(root, "beam-fade-out-x");
    expect(root.hasAttribute("data-fading")).toBe(false);
    expect(onDeactivate).toHaveBeenCalledOnce();
  });

  it("paints its first frame with the breathing values already in place", () => {
    render(BorderBeamTest);

    const root = beamRoot();
    const id = root.getAttribute("data-beam");
    expect(root.style.getPropertyValue(`--bw1-${id}`)).not.toBe("");
    expect(root.style.getPropertyValue(`--beam-hue-${id}`)).toMatch(/deg$/);
  });

  it("keeps the breathing values when the strength changes", async () => {
    const { rerender } = render(BorderBeamTest, { strength: 0.2 });

    const root = beamRoot();
    const id = root.getAttribute("data-beam");
    const width = root.style.getPropertyValue(`--bw1-${id}`);

    await rerender({ strength: 0.6 });

    expect(root.style.getPropertyValue("--beam-strength")).toBe("0.6");
    expect(root.style.getPropertyValue(`--bw1-${id}`)).toBe(width);
  });

  it("reports activation once the fade-in lands", async () => {
    const onActivate = vi.fn();
    render(BorderBeamTest, { onActivate });

    await fireAnimationEnd(beamRoot(), "beam-fade-in-x");

    expect(onActivate).toHaveBeenCalledOnce();
  });
});
