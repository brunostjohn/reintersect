// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { ThreadComposerState } from "./threadComposerState.svelte";

const ROOT_ID = "root-reply";
const OTHER_ROOT_ID = "other-root-reply";

describe("ThreadComposerState", () => {
  it("restores a draft target without requesting editor focus", () => {
    const state = new ThreadComposerState();

    state.restoreTarget(ROOT_ID);
    expect(state.floatingTargetId).toBe(ROOT_ID);
    expect(state.floatingFocusSignal).toBe(0);

    state.restoreTarget(null);
    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(0);
  });

  it("targets floating replies and refocuses repeated selections", () => {
    const state = new ThreadComposerState();

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(0);

    state.open(ROOT_ID);
    expect(state.floatingTargetId).toBe(ROOT_ID);
    expect(state.floatingFocusSignal).toBe(1);

    state.open(OTHER_ROOT_ID);
    expect(state.floatingTargetId).toBe(OTHER_ROOT_ID);
    expect(state.floatingFocusSignal).toBe(2);

    state.open(OTHER_ROOT_ID);
    expect(state.floatingTargetId).toBe(OTHER_ROOT_ID);
    expect(state.floatingFocusSignal).toBe(3);
  });

  it("clears and refocuses the floating post composer", () => {
    const state = new ThreadComposerState();

    state.open(ROOT_ID);
    state.replyToPost();

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(2);
  });

  it("clears the floating target without requesting focus", () => {
    const state = new ThreadComposerState();

    state.open(ROOT_ID);
    state.replyToPost({ focus: false });

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(1);
  });

  it("clears the floating target without changing its focus signal", () => {
    const state = new ThreadComposerState();

    state.open(ROOT_ID);
    state.clearFloatingTarget();

    expect(state.floatingTargetId).toBeNull();
    expect(state.floatingFocusSignal).toBe(1);
  });
});
