import type { ComponentProps } from "svelte";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Text from "./Text.svelte";

const FADE_MS = 500;
const CONTENT = "The first block is complete.\n\nThe second block is streaming";

const STREAMING_PROPS = {
  part: { type: "text", text: CONTENT, state: "streaming" },
  turn: { streaming: true },
} satisfies ComponentProps<typeof Text>;

const animatedWords = (element: Element | undefined) =>
  element?.querySelectorAll('span[style*="sd-fade"]').length ?? 0;
const paragraphs = () => [...document.querySelectorAll("p")];

beforeEach(() => {
  cleanup();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Text streaming animation", () => {
  it("animates only the last block of a streaming part", () => {
    render(Text, STREAMING_PROPS);

    const [first, second] = paragraphs();

    expect(animatedWords(first)).toBe(0);
    expect(animatedWords(second)).toBeGreaterThan(0);
  });

  it("drops the animated words once the part is done", async () => {
    const view = render(Text, STREAMING_PROPS);

    await view.rerender({
      ...STREAMING_PROPS,
      part: { type: "text", text: CONTENT, state: "done" },
    });
    vi.advanceTimersByTime(FADE_MS);
    flushSync();

    expect(animatedWords(document.body)).toBe(0);
  });

  it("drops the animated words once the turn stops streaming", async () => {
    const view = render(Text, STREAMING_PROPS);

    await view.rerender({ ...STREAMING_PROPS, turn: { streaming: false } });
    vi.advanceTimersByTime(FADE_MS);
    flushSync();

    expect(animatedWords(document.body)).toBe(0);
  });

  it("renders a settled part without animated words", () => {
    render(Text, {
      part: { type: "text", text: CONTENT, state: "done" },
      turn: { streaming: false },
    });

    expect(animatedWords(document.body)).toBe(0);
  });

  it("renders a part the turn is not streaming without animated words", () => {
    render(Text, { ...STREAMING_PROPS, turn: { streaming: false } });

    expect(animatedWords(document.body)).toBe(0);
  });
});
