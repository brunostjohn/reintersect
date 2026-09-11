import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginReplay, releaseReplay, shimmerPacing } from "./feature-replay";

interface FakeAnimation {
  animationName?: string;
  finished: Promise<void>;
  finish: () => void;
  cancel: () => void;
}

const animations: FakeAnimation[] = [];
const getAnimations = vi.fn(() => animations);
const originalGetAnimations = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "getAnimations",
);

const fakeAnimation = (animationName?: string) => {
  const resolver = { finish: () => {}, cancel: () => {} };
  const finished = new Promise<void>((resolve, reject) => {
    resolver.finish = resolve;
    resolver.cancel = () => reject(new DOMException("Cancelled", "AbortError"));
  });
  const animation: FakeAnimation = { animationName, finished, ...resolver };
  animations.push(animation);
  return animation;
};

const pointerEvent = (type: string, pointerType = "mouse") => {
  const event = new MouseEvent(type);
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const resizeCallbacks: ResizeObserverCallback[] = [];

class TestResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resizeCallbacks.push(callback);
  }

  observe() {}

  unobserve() {}

  disconnect = vi.fn();
}

const createShimmer = (art: HTMLElement, offsetWidth: number) => {
  const shimmer = document.createElement("span");
  shimmer.className = "ft-shimmer";
  Object.defineProperty(shimmer, "offsetWidth", { configurable: true, value: offsetWidth });
  art.append(shimmer);
  return shimmer;
};

const createCard = () => {
  const card = document.createElement("button");
  card.addEventListener("pointerenter", beginReplay);
  card.addEventListener("pointerleave", releaseReplay);
  document.body.append(card);
  return card;
};

beforeEach(() => {
  animations.length = 0;
  resizeCallbacks.length = 0;
  getAnimations.mockClear();
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  Object.defineProperty(HTMLElement.prototype, "getAnimations", {
    configurable: true,
    value: getAnimations,
  });
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  if (originalGetAnimations) {
    Object.defineProperty(HTMLElement.prototype, "getAnimations", originalGetAnimations);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
  }
});

describe("feature replay latch", () => {
  it("latches a fine-pointer hover and ignores touch", () => {
    const card = createCard();

    card.dispatchEvent(pointerEvent("pointerenter", "touch"));
    expect(card.hasAttribute("data-replay")).toBe(false);

    card.dispatchEvent(pointerEvent("pointerenter"));
    expect(card.hasAttribute("data-replay")).toBe(true);
  });

  it("does not rewrite the latch while a replay is running", () => {
    const card = createCard();
    const setAttribute = vi.spyOn(card, "setAttribute");

    card.dispatchEvent(pointerEvent("pointerenter"));
    card.dispatchEvent(pointerEvent("pointerenter"));

    expect(setAttribute).toHaveBeenCalledTimes(1);
    expect(card.hasAttribute("data-replay")).toBe(true);
  });

  it("holds the latch until every replay animation settles", async () => {
    const card = createCard();
    const shimmer = fakeAnimation("ft-shimmer");
    const pulse = fakeAnimation("ft-pulse");

    card.dispatchEvent(pointerEvent("pointerenter"));
    card.dispatchEvent(pointerEvent("pointerleave"));
    await settle();
    expect(card.hasAttribute("data-replay")).toBe(true);

    shimmer.finish();
    await settle();
    expect(card.hasAttribute("data-replay")).toBe(true);

    pulse.cancel();
    await settle();
    expect(card.hasAttribute("data-replay")).toBe(false);
  });

  it("ignores animations that are not replay primitives", async () => {
    const card = createCard();
    const shimmer = fakeAnimation("ft-shimmer");
    fakeAnimation("mo-shake");
    fakeAnimation();

    card.dispatchEvent(pointerEvent("pointerenter"));
    card.dispatchEvent(pointerEvent("pointerleave"));
    shimmer.finish();
    await settle();

    expect(card.hasAttribute("data-replay")).toBe(false);
  });

  it("does nothing on leave when no replay is latched", () => {
    const card = createCard();

    card.dispatchEvent(pointerEvent("pointerleave"));

    expect(getAnimations).not.toHaveBeenCalled();
  });
});

describe("shimmer pacing", () => {
  it("gives every shimmer a duration from its width at a constant pace", () => {
    const art = document.createElement("div");
    const word = createShimmer(art, 60);
    const paragraph = createShimmer(art, 320);
    document.body.append(art);

    shimmerPacing(art);
    resizeCallbacks[0]?.([], new TestResizeObserver(() => {}));

    expect(word.style.getPropertyValue("--ft-shimmer-duration")).toBe("1200ms");
    expect(paragraph.style.getPropertyValue("--ft-shimmer-duration")).toBe("2500ms");
  });

  it("re-paces on resize and stops observing on cleanup", () => {
    const art = document.createElement("div");
    const shimmer = createShimmer(art, 60);
    document.body.append(art);

    const cleanup = shimmerPacing(art);
    resizeCallbacks[0]?.([], new TestResizeObserver(() => {}));
    Object.defineProperty(shimmer, "offsetWidth", { configurable: true, value: 220 });
    resizeCallbacks[0]?.([], new TestResizeObserver(() => {}));

    expect(shimmer.style.getPropertyValue("--ft-shimmer-duration")).toBe("2000ms");
    expect(typeof cleanup).toBe("function");
  });
});
