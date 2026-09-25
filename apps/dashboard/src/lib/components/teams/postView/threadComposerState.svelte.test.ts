// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { ThreadComposerState } from "./threadComposerState.svelte";

const ROOT_ID = "root-reply";
const OTHER_ROOT_ID = "other-root-reply";

describe("ThreadComposerState", () => {
  it("tracks open composers and re-fires focus signals per open", () => {
    const state = new ThreadComposerState();

    expect(state.isOpen(ROOT_ID)).toBe(false);
    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(0);

    state.open(ROOT_ID);
    expect(state.openIds).toEqual([ROOT_ID]);
    expect(state.focusSignal(ROOT_ID)).toBe(1);

    state.open(ROOT_ID);
    expect(state.focusSignal(ROOT_ID)).toBe(2);
    expect(state.openIds).toEqual([ROOT_ID]);
  });

  it("targets floating replies and refocuses repeated selections", () => {
    const state = new ThreadComposerState({ floating: true });

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(0);
    expect(state.isOpen(ROOT_ID)).toBe(false);
    expect(state.openIds).toEqual([]);

    state.open(ROOT_ID);
    expect(state.floatingTargetId).toBe(ROOT_ID);
    expect(state.floatingFocusSignal).toBe(1);

    state.open(OTHER_ROOT_ID);
    expect(state.floatingTargetId).toBe(OTHER_ROOT_ID);
    expect(state.floatingFocusSignal).toBe(2);

    state.open(OTHER_ROOT_ID);
    expect(state.floatingTargetId).toBe(OTHER_ROOT_ID);
    expect(state.floatingFocusSignal).toBe(3);
    expect(state.openIds).toEqual([]);
  });

  it("clears and refocuses the floating post composer", () => {
    const state = new ThreadComposerState({ floating: true });

    state.open(ROOT_ID);
    state.replyToPost();

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(2);
  });

  it("clears the floating target without requesting focus", () => {
    const state = new ThreadComposerState({ floating: true });

    state.open(ROOT_ID);
    state.replyToPost({ focus: false });

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(1);
  });

  it("clears the floating target without changing its focus signal", () => {
    const state = new ThreadComposerState({ floating: true });

    state.open(ROOT_ID);
    state.clearFloatingTarget();

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(1);
  });

  it("clears a matching floating target on close", () => {
    const state = new ThreadComposerState({ floating: true });

    state.open(ROOT_ID);
    state.close(ROOT_ID);

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(1);
    expect(state.openIds).toEqual([]);
  });

  it("removes the composer and its bookkeeping on close", () => {
    const state = new ThreadComposerState();

    state.open(ROOT_ID);
    state.markConsumed(ROOT_ID, 1);
    state.setOverlayHeight(ROOT_ID, 120);
    state.close(ROOT_ID);

    expect(state.isOpen(ROOT_ID)).toBe(false);
    expect(state.openIds).toEqual([]);
    expect(state.consumedSignal(ROOT_ID)).toBeUndefined();
    expect(state.overlayHeightOf(ROOT_ID)).toBeUndefined();
  });

  it("leaves slot ownership with the registrar across close", () => {
    const state = new ThreadComposerState();
    const slot = { element: document.createElement("div"), rowKey: "row-1" };

    state.open(ROOT_ID);
    const unregister = state.registerSlot(ROOT_ID, slot);
    state.close(ROOT_ID);

    expect(state.slotOf(ROOT_ID)).toBe(slot);

    unregister();

    expect(state.slotOf(ROOT_ID)).toBeUndefined();
  });
});
