import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INTENT_PREFETCH_BUDGET,
  PREFETCH_INTENT_REST_MS,
} from "$lib/prefetches/usePrefetchIntent.svelte";
import { MEMBER_HOVER_OPEN_DELAY_MS } from "./memberHover.svelte";
import { MemberHoverCardState } from "./memberHoverCardState.svelte";

interface PointerInit {
  readonly pointerType?: string;
  readonly isPrimary?: boolean;
  readonly button?: number;
  readonly movementX?: number;
}

const states: Array<MemberHoverCardState> = [];

const armedAnchor = () => {
  const anchor = document.createElement("a");
  const state = new MemberHoverCardState(anchor);

  states.push(state);
  anchor.addEventListener("pointerenter", state.pointerEnter);
  anchor.addEventListener("pointermove", state.pointerMove);
  anchor.addEventListener("pointerleave", state.pointerLeave);
  anchor.addEventListener("pointerdown", state.pointerDown);
  anchor.addEventListener("pointerup", state.pointerUp);
  anchor.addEventListener("pointercancel", state.pointerCancel);
  document.body.append(anchor);

  const dispatch = (type: string, init: PointerInit = {}) => {
    anchor.dispatchEvent(
      Object.assign(new Event(type), {
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        movementX: 0,
        movementY: 0,
        relatedTarget: null,
        ...init,
      }),
    );
  };

  const rest = (pointerType = "mouse") => {
    dispatch("pointerenter", { pointerType });
    dispatch("pointermove", { pointerType, movementX: 3 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  };

  return { anchor, state, dispatch, rest };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const state of states.splice(0)) state.dispose();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("MemberHoverCardState", () => {
  it("anchors the hover card to the element that armed it", () => {
    const { anchor, state } = armedAnchor();

    expect(state.hover.anchor).toBe(anchor);
    expect(state.prefetching).toBe(false);
    expect(state.hover.mounted).toBe(false);
  });

  it("prefetches once a mouse rests on the link, and while it presses the link", () => {
    const { state, dispatch } = armedAnchor();

    dispatch("pointerenter");
    expect(state.prefetching).toBe(false);

    dispatch("pointermove", { movementX: 3 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
    expect(state.prefetching).toBe(false);

    vi.advanceTimersByTime(1);
    expect(state.prefetching).toBe(true);

    dispatch("pointerleave");
    expect(state.prefetching).toBe(false);

    dispatch("pointerdown");
    expect(state.prefetching).toBe(true);

    dispatch("pointerup");
    expect(state.prefetching).toBe(false);

    dispatch("pointerdown");
    dispatch("pointercancel");
    expect(state.prefetching).toBe(false);
  });

  it("never prefetches for a pointer that only passes over, or a list scrolling under it", () => {
    const { state, dispatch } = armedAnchor();

    dispatch("pointerenter");
    dispatch("pointermove", { movementX: 0 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS * 4);
    expect(state.prefetching).toBe(false);

    dispatch("pointermove", { movementX: 3 });
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS - 1);
    dispatch("pointerleave");
    vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
    expect(state.prefetching).toBe(false);
  });

  it("opens the card after the hover delay", () => {
    const { state, dispatch } = armedAnchor();

    dispatch("pointerenter");
    vi.advanceTimersByTime(MEMBER_HOVER_OPEN_DELAY_MS - 1);
    expect(state.hover.open).toBe(false);

    vi.advanceTimersByTime(1);
    expect(state.hover.open).toBe(true);
    expect(state.hover.mounted).toBe(true);
  });

  it("neither opens nor prefetches on a touch hover", () => {
    const { state, rest } = armedAnchor();

    rest("touch");
    vi.advanceTimersByTime(MEMBER_HOVER_OPEN_DELAY_MS * 2);

    expect(state.prefetching).toBe(false);
    expect(state.hover.open).toBe(false);
  });

  it("shares the app's intent budget, so a newer intent revokes the oldest", () => {
    const anchors = Array.from({ length: INTENT_PREFETCH_BUDGET + 1 }, armedAnchor);
    const [oldest, ...newer] = anchors;

    oldest?.rest();
    for (const { dispatch } of newer) dispatch("pointerdown");

    expect(oldest?.state.prefetching).toBe(false);
    expect(newer.map(({ state }) => state.prefetching)).toEqual(newer.map(() => true));
  });

  it("returns its lease when disposed, so it never evicts a live intent", () => {
    const held = Array.from({ length: INTENT_PREFETCH_BUDGET - 1 }, armedAnchor);
    const disposed = armedAnchor();
    const next = armedAnchor();

    for (const { dispatch } of held) dispatch("pointerdown");
    disposed.dispatch("pointerdown");
    disposed.state.dispose();
    next.dispatch("pointerdown");

    expect(disposed.state.prefetching).toBe(false);
    expect([...held, next].map(({ state }) => state.prefetching)).toEqual(
      [...held, next].map(() => true),
    );
  });
});
