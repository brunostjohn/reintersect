import { render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PrefetchIntentHarness from "./PrefetchIntentHarness.test.svelte";
import {
  INTENT_PREFETCH_BUDGET,
  INTENT_PREFETCH_TTL,
  PREFETCH_INTENT_REST_MS,
  usePrefetchIntent,
} from "./usePrefetchIntent.svelte";

interface PointerOptions {
  button?: number;
  isPrimary?: boolean;
  pointerType?: string;
  movementX?: number;
  target?: EventTarget;
}

const detachers: Array<() => void> = [];

const setup = async () => {
  const onIntent = vi.fn();
  const intent = usePrefetchIntent(onIntent);
  const row = document.createElement("div");
  const link = document.createElement("a");
  const action = document.createElement("button");
  row.append(link, action);
  document.body.append(row);

  const detach = intent.attach(row);
  detachers.push(detach);
  await tick();

  const pointer = (type: string, options: PointerOptions = {}) => {
    const {
      button = 0,
      isPrimary = true,
      pointerType = "mouse",
      movementX = 0,
      target = row,
    } = options;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    Object.defineProperty(event, "isPrimary", { value: isPrimary });
    Object.defineProperty(event, "button", { value: button });
    Object.defineProperty(event, "movementX", { value: movementX });
    Object.defineProperty(event, "movementY", { value: 0 });
    target.dispatchEvent(event);
    return event;
  };

  const hover = (pointerType = "mouse") => {
    pointer("pointerenter", { pointerType });
    pointer("pointermove", { pointerType, movementX: 3 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  };

  return { action, detach, hover, intent, link, onIntent, pointer, row };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const detach of detachers.splice(0)) detach();
  document.body.replaceChildren();
  vi.useRealTimers();
});

test("hover arms after the pointer rests and releases on exit", async () => {
  const { hover, intent, onIntent, pointer } = await setup();
  expect(INTENT_PREFETCH_TTL).toBe("2m");
  expect(intent.active).toBe(false);

  pointer("pointerenter");
  pointer("pointermove", { movementX: 4 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();

  vi.advanceTimersByTime(1);
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledOnce();

  pointer("pointerleave");
  expect(intent.active).toBe(false);
  hover();
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledTimes(2);
});

test("a moving pointer restarts the rest and an exit drops it", async () => {
  const { intent, pointer } = await setup();

  pointer("pointermove", { movementX: 2 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 20);
  pointer("pointermove", { movementX: 2 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 20);
  expect(intent.active).toBe(false);

  pointer("pointerleave");
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);
  expect(intent.active).toBe(false);
});

test("a list scrolling under a still pointer never arms hover", async () => {
  const { intent, onIntent, pointer } = await setup();

  pointer("pointerenter");
  pointer("pointermove", { movementX: 0 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 4);

  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();
});

test("pointer exit preserves keyboard focus, including focus moving within the row", async () => {
  const { action, hover, intent, link, pointer } = await setup();
  hover();
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerleave");
  expect(intent.active).toBe(true);

  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: action }));
  expect(intent.active).toBe(true);
  action.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  expect(intent.active).toBe(false);
});

test("focus arms at once and its exit preserves hover until the pointer also leaves", async () => {
  const { hover, intent, link, onIntent, pointer } = await setup();
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledOnce();

  hover();
  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
  expect(intent.active).toBe(true);
  pointer("pointerleave");
  expect(intent.active).toBe(false);
});

test("touch does not arm hover and pointer cancellation releases it", async () => {
  const { hover, intent, onIntent, pointer } = await setup();
  hover("touch");
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();
  hover("pen");
  expect(intent.active).toBe(true);
  pointer("pointercancel", { pointerType: "pen" });
  expect(intent.active).toBe(false);
});

test.each(["mouse", "pen", "touch"])(
  "primary %s pointerdown warms before click and releases on pointerup",
  async (pointerType) => {
    const { action, intent, onIntent, pointer } = await setup();

    const down = pointer("pointerdown", {
      button: 0,
      isPrimary: true,
      pointerType,
      target: action,
    });
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();
    expect(down.defaultPrevented).toBe(false);

    pointer("pointerup", { isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
    pointer("click", { target: action });
    expect(onIntent).toHaveBeenCalledOnce();
  },
);

test.each(["mouse", "pen", "touch"])(
  "secondary and non-primary %s pointers do not arm or release a primary intent",
  async (pointerType) => {
    const { action, intent, onIntent, pointer } = await setup();

    pointer("pointerdown", {
      button: 0,
      isPrimary: false,
      pointerType,
      target: action,
    });
    pointer("pointerdown", { button: 1, isPrimary: true, pointerType, target: action });
    pointer("pointerdown", { button: 2, isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
    expect(onIntent).not.toHaveBeenCalled();

    pointer("pointerdown", {
      button: 0,
      isPrimary: true,
      pointerType,
      target: action,
    });
    pointer("pointerup", { isPrimary: false, pointerType, target: action });
    pointer("pointercancel", { isPrimary: false, pointerType, target: action });
    pointer("pointerleave", { isPrimary: false, pointerType });
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();

    pointer("pointercancel", { isPrimary: true, pointerType, target: action });
    expect(intent.active).toBe(false);
  },
);

test.each(["mouse", "pen"])(
  "%s drag outside releases pressed intent before an outside pointerup",
  async (pointerType) => {
    const { hover, intent, pointer } = await setup();
    hover(pointerType);
    pointer("pointerdown", { pointerType });
    expect(intent.active).toBe(true);

    pointer("pointerleave", { pointerType });
    expect(intent.active).toBe(false);
    pointer("pointerup", { pointerType, target: document.body });
    expect(intent.active).toBe(false);
  },
);

test("mouse release preserves hover until exit", async () => {
  const { hover, intent, pointer } = await setup();
  hover();
  pointer("pointerdown");
  pointer("pointerup");
  expect(intent.active).toBe(true);

  pointer("pointerleave");
  expect(intent.active).toBe(false);
});

test("a press cancels a pending rest so the hover cannot re-fire after release", async () => {
  const { intent, onIntent, pointer } = await setup();
  pointer("pointermove", { movementX: 2 });
  pointer("pointerdown");
  pointer("pointerup");
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 2);

  expect(intent.active).toBe(false);
  expect(onIntent).toHaveBeenCalledOnce();
});

test("touch intent coexists with hover and focus and nested targets", async () => {
  const { action, hover, intent, link, pointer } = await setup();

  hover();
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: action,
  });
  pointer("pointerleave");
  expect(intent.active).toBe(true);

  pointer("pointerup", { isPrimary: true, pointerType: "touch", target: action });
  expect(intent.active).toBe(true);
  link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  expect(intent.active).toBe(false);
});

test("sweeping twenty rows arms only the row the pointer rests on", async () => {
  const rows = await Promise.all(Array.from({ length: 20 }, setup));
  for (const { pointer } of rows) {
    pointer("pointerenter");
    pointer("pointermove", { movementX: 6 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS / 3);
    pointer("pointerleave");
  }
  expect(rows.filter((row) => row.intent.active)).toHaveLength(0);
  expect(rows.filter((row) => row.onIntent.mock.calls.length > 0)).toHaveLength(0);

  rows[19]?.hover();
  expect(rows.filter((row) => row.intent.active)).toHaveLength(1);
  expect(rows[19]?.intent.active).toBe(true);
});

test("the intent budget revokes the oldest owner once newer intents exceed it", async () => {
  const rows = await Promise.all(Array.from({ length: INTENT_PREFETCH_BUDGET + 1 }, setup));
  for (const { link } of rows) link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  expect(rows.map(({ intent }) => intent.active)).toEqual([
    false,
    ...Array.from({ length: INTENT_PREFETCH_BUDGET }, () => true),
  ]);

  const [oldest] = rows;
  oldest?.link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(oldest?.intent.active).toBe(true);
  expect(rows[1]?.intent.active).toBe(false);
});

test("releasing an intent frees its budget slot without revoking anyone", async () => {
  const rows = await Promise.all(Array.from({ length: INTENT_PREFETCH_BUDGET + 1 }, setup));
  const [first, second, third] = rows;
  first?.link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  second?.link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  first?.link.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
  third?.link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  expect(rows.map(({ intent }) => intent.active)).toEqual([false, true, true]);
});

test("detaching clears both intents and removes listeners before reattaching", async () => {
  const { detach, hover, intent, link, onIntent, pointer, row } = await setup();
  hover();
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: link,
  });
  expect(intent.active).toBe(true);

  detach();
  expect(intent.active).toBe(false);
  onIntent.mockClear();
  hover();
  pointer("pointerdown", {
    button: 0,
    isPrimary: true,
    pointerType: "touch",
    target: link,
  });
  link.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();

  const detachAgain = intent.attach(row);
  await tick();
  hover();
  expect(intent.active).toBe(true);
  expect(onIntent).toHaveBeenCalledOnce();
  detachAgain();
});

test.each(["sidebar", "command"] as const)(
  "%s forwards the attachment, preserves consumer handlers, and cleans up on removal",
  async (kind) => {
    const onIntent = vi.fn();
    const onfocusin = vi.fn();
    const intent = usePrefetchIntent(onIntent);
    const view = render(PrefetchIntentHarness, { kind, intent, onfocusin });
    await tick();
    const target = view.getByTestId("intent-target");
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick();

    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledOnce();
    expect(onfocusin).toHaveBeenCalledOnce();
    expect(view.getByTestId("intent-state").textContent).toBe("true");

    await view.rerender({ visible: false });
    expect(intent.active).toBe(false);
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(onIntent).toHaveBeenCalledOnce();

    await view.rerender({ visible: true });
    view.getByTestId("intent-target").dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick();
    expect(intent.active).toBe(true);
    expect(onIntent).toHaveBeenCalledTimes(2);

    view.unmount();
    await tick();
    expect(intent.active).toBe(false);
  },
);

test("immediate detach cancels deferred pointer listener registration", async () => {
  const onIntent = vi.fn();
  const intent = usePrefetchIntent(onIntent);
  const target = document.createElement("div");
  document.body.append(target);
  const detach = intent.attach(target);
  detach();
  await tick();

  target.dispatchEvent(new Event("pointerdown"));
  target.dispatchEvent(new FocusEvent("focusin"));
  expect(intent.active).toBe(false);
  expect(onIntent).not.toHaveBeenCalled();
});
