import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUOTE_FLASH_PENDING_MS, QuoteFlashState } from "./quoteFlash.svelte";

const ANCHOR = { exact: "by Friday", prefix: "Ship it ", suffix: " please", start: 8 };

describe("QuoteFlashState", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hands the pending anchor to the matching body once", () => {
    const state = new QuoteFlashState();

    state.request({ kind: "reply", id: "reply-1" }, ANCHOR);

    expect(state.take("reply", "reply-1")).toEqual(ANCHOR);
    expect(state.take("reply", "reply-1")).toBeNull();
    expect(state.pending).toBeNull();
  });

  it("keeps the request for its own source only", () => {
    const state = new QuoteFlashState();

    state.request({ kind: "reply", id: "reply-1" }, ANCHOR);

    expect(state.take("post", "reply-1")).toBeNull();
    expect(state.take("reply", "reply-2")).toBeNull();
    expect(state.take("reply", "reply-1")).toEqual(ANCHOR);
  });

  it("replaces an earlier request", () => {
    const state = new QuoteFlashState();

    state.request({ kind: "reply", id: "reply-1" }, ANCHOR);
    state.request({ kind: "post", id: "post-1" }, ANCHOR);

    expect(state.take("reply", "reply-1")).toBeNull();
    expect(state.take("post", "post-1")).toEqual(ANCHOR);
  });

  it("drops a request whose body never mounts", () => {
    const state = new QuoteFlashState();

    state.request({ kind: "reply", id: "reply-1" }, ANCHOR);
    vi.advanceTimersByTime(QUOTE_FLASH_PENDING_MS);

    expect(state.take("reply", "reply-1")).toBeNull();
  });
});
