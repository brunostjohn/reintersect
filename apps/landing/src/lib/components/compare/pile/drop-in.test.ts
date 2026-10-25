import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropIn } from "./drop-in";

class TestIntersectionObserver {
  static current: TestIntersectionObserver | undefined;

  readonly callback: IntersectionObserverCallback;
  readonly observe = vi.fn<(element: Element) => void>();
  readonly disconnect = vi.fn<() => void>();

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    TestIntersectionObserver.current = this;
  }

  enter() {
    this.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

const landing = { resolve: () => {} };

const mount = (top: number) => {
  const node = document.createElement("div");
  document.body.append(node);
  vi.spyOn(node, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 360, 605));
  const finished = new Promise<void>((resolve) => {
    landing.resolve = resolve;
  });
  Object.defineProperty(node, "getAnimations", {
    value: () => [{ finished }],
  });
  const detach = dropIn(node);
  return { node, detach };
};

beforeEach(() => {
  TestIntersectionObserver.current = undefined;
  vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(668);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("dropIn", () => {
  it("leaves cards that are already on screen at hydration as the server drew them", () => {
    const { node } = mount(300);

    expect(node.hasAttribute("data-armed")).toBe(false);
    expect(TestIntersectionObserver.current).toBeUndefined();
  });

  it("arms cards below the play line and plays them when they arrive", () => {
    const { node } = mount(1400);

    expect(node.hasAttribute("data-armed")).toBe(true);
    expect(node.hasAttribute("data-play")).toBe(false);

    TestIntersectionObserver.current?.enter();

    expect(node.hasAttribute("data-play")).toBe(true);
  });

  it("holds the heap's height until every card has landed", async () => {
    const { node } = mount(1400);

    TestIntersectionObserver.current?.enter();

    expect(node.style.height).toBe("605px");
    landing.resolve();
    await vi.waitFor(() => expect(node.style.height).toBe(""));
  });

  it("lets go of the height when the window resizes mid-drop", () => {
    const { node } = mount(1400);

    TestIntersectionObserver.current?.enter();
    window.dispatchEvent(new Event("resize"));

    expect(node.style.height).toBe("");
  });

  it("disconnects and lets go of the height when detached", () => {
    const { node, detach } = mount(1400);
    const observer = TestIntersectionObserver.current;

    observer?.enter();
    if (typeof detach === "function") detach();

    expect(observer?.disconnect).toHaveBeenCalled();
    expect(node.style.height).toBe("");
  });
});
