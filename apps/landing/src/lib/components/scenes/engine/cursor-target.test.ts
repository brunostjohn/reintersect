import { afterEach, describe, expect, it, vi } from "vitest";
import { measureCursorTarget, resolveDemoTarget } from "./cursor-target";

const box = (node: HTMLElement, rect: DOMRect) =>
  vi.spyOn(node, "getBoundingClientRect").mockReturnValue(rect);

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("measureCursorTarget", () => {
  it("prefers the candidate whose inline ancestor opacity is visible", () => {
    const stage = document.createElement("div");
    const hidden = document.createElement("div");
    const shown = document.createElement("div");
    const first = document.createElement("button");
    const second = document.createElement("button");
    hidden.style.opacity = "0";
    first.dataset.demo = "resolve";
    second.dataset.demo = "resolve";
    hidden.append(first);
    shown.append(second);
    stage.append(hidden, shown);
    document.body.append(stage);
    box(stage, new DOMRect(0, 0, 1000, 600));
    box(first, new DOMRect(10, 10, 30, 30));
    box(second, new DOMRect(100, 200, 30, 30));

    expect(measureCursorTarget(stage, "resolve")?.point).toEqual({ x: 115, y: 215 });
  });

  it("skips candidates without a layout box", () => {
    const stage = document.createElement("div");
    const collapsed = document.createElement("button");
    const laidOut = document.createElement("button");
    collapsed.dataset.demo = "post";
    laidOut.dataset.demo = "post";
    stage.append(collapsed, laidOut);
    document.body.append(stage);
    box(stage, new DOMRect(0, 0, 1000, 600));
    box(collapsed, new DOMRect(0, 0, 0, 0));
    box(laidOut, new DOMRect(40, 40, 20, 20));

    expect(measureCursorTarget(stage, "post")?.point).toEqual({ x: 50, y: 50 });
  });

  it("reuses the resolved node until it disappears", () => {
    const stage = document.createElement("div");
    const button = document.createElement("button");
    button.dataset.demo = "cite";
    stage.append(button);
    document.body.append(stage);
    box(stage, new DOMRect(0, 0, 1000, 600));
    box(button, new DOMRect(100, 100, 10, 10));
    const query = vi.spyOn(stage, "querySelectorAll");

    measureCursorTarget(stage, "cite");
    measureCursorTarget(stage, "cite");
    expect(query).toHaveBeenCalledOnce();

    button.remove();
    expect(measureCursorTarget(stage, "cite")).toBeUndefined();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("never reads computed styles", () => {
    const stage = document.createElement("div");
    const button = document.createElement("button");
    button.dataset.demo = "execute";
    stage.append(button);
    document.body.append(stage);
    box(stage, new DOMRect(0, 0, 1000, 600));
    box(button, new DOMRect(0, 0, 10, 10));
    const computed = vi.spyOn(window, "getComputedStyle");

    measureCursorTarget(stage, "execute");

    expect(computed).not.toHaveBeenCalled();
  });

  it("resolves the visible node for the camera and the find patch", () => {
    const stage = document.createElement("div");
    const faded = document.createElement("div");
    const shown = document.createElement("div");
    faded.dataset.demo = "hint-source";
    faded.style.opacity = "0.02";
    shown.dataset.demo = "hint-source";
    stage.append(faded, shown);
    document.body.append(stage);
    box(faded, new DOMRect(0, 0, 40, 20));
    box(shown, new DOMRect(200, 120, 80, 20));

    expect(resolveDemoTarget(stage, "hint-source")?.node).toBe(shown);
    expect(resolveDemoTarget(stage, "missing")).toBeUndefined();
  });
});
