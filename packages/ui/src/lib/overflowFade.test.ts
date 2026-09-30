// @vitest-environment jsdom

import { Predicate } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { overflowFade } from "./overflowFade";

interface ScrollBox {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

const scrollBox = (box: ScrollBox) => {
  const node = document.createElement("div");

  node.append(document.createElement("ol"));
  Object.defineProperties(node, {
    scrollTop: { configurable: true, get: () => box.scrollTop },
    clientHeight: { configurable: true, get: () => box.clientHeight },
    scrollHeight: { configurable: true, get: () => box.scrollHeight },
  });

  return node;
};

const fades = (node: HTMLElement) => ({
  top: node.style.getPropertyValue("--overflow-fade-top"),
  bottom: node.style.getPropertyValue("--overflow-fade-bottom"),
});

class NoopResizeObserver {
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("overflowFade", () => {
  it("fades only the bottom edge at the top of a long list", () => {
    const node = scrollBox({ scrollTop: 0, clientHeight: 200, scrollHeight: 800 });

    overflowFade(node);

    expect(fades(node)).toEqual({ top: "0px", bottom: "28px" });
  });

  it("fades both edges in the middle and only the top at the end", () => {
    const box = { scrollTop: 300, clientHeight: 200, scrollHeight: 800 };
    const node = scrollBox(box);

    overflowFade(node);

    expect(fades(node)).toEqual({ top: "28px", bottom: "28px" });

    box.scrollTop = 600;
    node.dispatchEvent(new Event("scroll"));

    expect(fades(node)).toEqual({ top: "28px", bottom: "0px" });
  });

  it("clears both edges when it detaches", () => {
    const node = scrollBox({ scrollTop: 300, clientHeight: 200, scrollHeight: 800 });
    const detach = overflowFade(node);

    if (Predicate.isFunction(detach)) detach();

    expect(fades(node)).toEqual({ top: "", bottom: "" });
  });
});
