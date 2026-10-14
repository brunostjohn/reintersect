import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { intentLeases, PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import { createPaneIntent } from "./paneIntent";

const pointer = (type: string, init: Partial<PointerEventInit> & { movementX?: number }) => {
  const event = new MouseEvent(type, { bubbles: true, button: init.button ?? 0 });
  Object.defineProperties(event, {
    pointerType: { value: init.pointerType ?? "mouse" },
    isPrimary: { value: init.isPrimary ?? true },
    movementX: { value: init.movementX ?? 0 },
    movementY: { value: init.movementY ?? 0 },
  });
  return event;
};

const listenersAttached = () => Promise.resolve();

const setup = async (postId = "conversation-1") => {
  const intent = createPaneIntent();
  const element = document.createElement("a");
  const detach = intent.attach({ postId })(element);
  await listenersAttached();
  return { intent, element, detach };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pane intent", () => {
  it("lands once the pointer moves onto the link and rests there", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 4 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
    expect(intent.target).toBeNull();

    vi.advanceTimersByTime(1);
    expect(intent.target).toEqual({ postId: "conversation-1" });
  });

  it("ignores hovers caused by the list scrolling under a still pointer", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 0 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 4);

    expect(intent.target).toBeNull();
  });

  it("restarts the rest while the pointer keeps moving", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 3 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 20);
    element.dispatchEvent(pointer("pointermove", { movementY: 2 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 20);

    expect(intent.target).toBeNull();
  });

  it("drops the pending rest when the pointer leaves first", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 5 }));
    element.dispatchEvent(pointer("pointerleave", {}));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

    expect(intent.target).toBeNull();
  });

  it("lands at once on a primary press", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointerdown", {}));

    expect(intent.target).toEqual({ postId: "conversation-1" });
  });

  it("ignores touch movement", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { pointerType: "touch", movementX: 9 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

    expect(intent.target).toBeNull();
  });

  it("keeps the last landed conversation when another link starts resting", async () => {
    const intent = createPaneIntent();
    const first = document.createElement("a");
    const second = document.createElement("a");
    intent.attach({ postId: "first" })(first);
    intent.attach({ postId: "second" })(second);
    await listenersAttached();

    first.dispatchEvent(pointer("pointerdown", {}));
    second.dispatchEvent(pointer("pointermove", { movementX: 2 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);

    expect(intent.target).toEqual({ postId: "first" });
  });

  it("cancels its pending rest when the link unmounts", async () => {
    const { intent, element, detach } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 2 }));
    detach?.();
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

    expect(intent.target).toBeNull();
  });

  it("carries a reply target so the pane warms the landing window", async () => {
    const intent = createPaneIntent();
    const element = document.createElement("a");
    intent.attach({ postId: "conversation-1", replyId: "reply-1" })(element);
    await listenersAttached();

    element.dispatchEvent(new FocusEvent("focusin"));

    expect(intent.target).toEqual({ postId: "conversation-1", replyId: "reply-1" });
  });

  it("gives its prefetch up once newer intents fill the budget", async () => {
    const { intent, element } = await setup();
    const others = Array.from({ length: 2 }, () => vi.fn());

    element.dispatchEvent(pointer("pointerdown", {}));
    const releases = others.map((revoke) => intentLeases.claim(revoke));

    expect(intent.target).toBeNull();
    expect(others[0]).not.toHaveBeenCalled();
    for (const release of releases) release();
  });

  it("keeps one budget lease while the same target lands again", async () => {
    const { intent, element } = await setup();
    const other = vi.fn();

    element.dispatchEvent(pointer("pointerdown", {}));
    element.dispatchEvent(new FocusEvent("focusin"));
    const release = intentLeases.claim(other);

    expect(intent.target).toEqual({ postId: "conversation-1" });
    expect(other).not.toHaveBeenCalled();
    release();
  });
});
