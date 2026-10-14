import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRouteIntent } from "./slotIntent.svelte";
import { intentLeases, PREFETCH_INTENT_REST_MS } from "./usePrefetchIntent.svelte";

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

const setup = async (href = "/settings/workspace/billing") => {
  const intent = createRouteIntent();
  const element = document.createElement("a");
  const detach = intent.attach(href)(element);
  await listenersAttached();
  return { intent, element, detach };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("route intent", () => {
  it("lands once the pointer moves onto the link and rests there", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 4 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
    expect(intent.target).toBeNull();

    vi.advanceTimersByTime(1);
    expect(intent.target).toBe("/settings/workspace/billing");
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

  it("lands at once on a primary press or keyboard focus", async () => {
    const pressed = await setup("/settings/workspace/members");
    const focused = await setup("/settings/developer/api-keys");

    pressed.element.dispatchEvent(pointer("pointerdown", {}));
    focused.element.dispatchEvent(new FocusEvent("focusin"));

    expect(pressed.intent.target).toBe("/settings/workspace/members");
    expect(focused.intent.target).toBe("/settings/developer/api-keys");
  });

  it("ignores secondary presses and touch movement", async () => {
    const { intent, element } = await setup();

    element.dispatchEvent(pointer("pointerdown", { button: 2 }));
    element.dispatchEvent(pointer("pointermove", { pointerType: "touch", movementX: 9 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

    expect(intent.target).toBeNull();
  });

  it("keeps the last landed link while another starts resting, then moves to it", async () => {
    const intent = createRouteIntent();
    const first = document.createElement("a");
    const second = document.createElement("a");
    intent.attach("/settings/profile")(first);
    intent.attach("/settings/workspace/emoji")(second);
    await listenersAttached();

    first.dispatchEvent(pointer("pointerdown", {}));
    second.dispatchEvent(pointer("pointermove", { movementX: 2 }));
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
    expect(intent.target).toBe("/settings/profile");

    vi.advanceTimersByTime(1);
    expect(intent.target).toBe("/settings/workspace/emoji");
  });

  it("cancels its pending rest when the link unmounts", async () => {
    const { intent, element, detach } = await setup();

    element.dispatchEvent(pointer("pointermove", { movementX: 2 }));
    detach?.();
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

    expect(intent.target).toBeNull();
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

  it("keeps one budget lease while the same link lands again", async () => {
    const { intent, element } = await setup();
    const other = vi.fn();

    element.dispatchEvent(pointer("pointerdown", {}));
    element.dispatchEvent(new FocusEvent("focusin"));
    const release = intentLeases.claim(other);

    expect(intent.target).toBe("/settings/workspace/billing");
    expect(other).not.toHaveBeenCalled();
    release();
  });
});
