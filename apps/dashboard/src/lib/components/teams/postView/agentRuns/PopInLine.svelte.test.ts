import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PopInLine from "./PopInLine.svelte";

const cascade = () => document.querySelector(".pop-in");

const shimmerText = () => document.querySelector(".shimmer")?.textContent;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("PopInLine", () => {
  it("shimmers straight away on first render", () => {
    render(PopInLine, { text: "Starting…", changeKey: "starting", shimmer: true });

    expect(cascade()).toBeNull();
    expect(shimmerText()).toBe("Starting…");
  });

  it("holds the cascade for exactly as long as the last word animates", async () => {
    const { rerender } = render(PopInLine, { text: "Starting…", changeKey: "starting" });

    await rerender({ text: "one two three", changeKey: "three" });
    await tick();

    expect(cascade()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(407);
    expect(cascade()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(cascade()).toBeNull();
  });

  it("hands the line back to the shimmer once the cascade lands", async () => {
    const { rerender } = render(PopInLine, {
      text: "Starting…",
      changeKey: "starting",
      shimmer: true,
    });

    await rerender({ text: "Reading the conversation", changeKey: "reading", shimmer: true });
    await tick();

    expect(shimmerText()).toBeUndefined();

    await vi.advanceTimersByTimeAsync(432);

    expect(cascade()).toBeNull();
    expect(shimmerText()).toBe("Reading the conversation");
  });

  it("does not strand the cascade when the text changes without its meaning", async () => {
    const { rerender } = render(PopInLine, {
      text: "Starting…",
      changeKey: "starting",
      shimmer: true,
    });

    await rerender({
      text: "Needs access to github",
      changeKey: "blocked:connection:github",
      shimmer: true,
    });
    await tick();
    await vi.advanceTimersByTimeAsync(200);

    await rerender({
      text: "Needs access to GitHub",
      changeKey: "blocked:connection:github",
      shimmer: true,
    });
    await tick();
    await vi.advanceTimersByTimeAsync(232);

    expect(cascade()).toBeNull();
    expect(shimmerText()).toBe("Needs access to GitHub");
  });
});
