import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PopInLine, {
  POP_IN_DURATION_MS,
  POP_IN_STAGGER_MS,
  POP_OUT_DURATION_MS,
} from "./PopInLine.svelte";

const PARTWAY_MS = 200;

const holdMs = (wordCount: number) =>
  POP_OUT_DURATION_MS + POP_IN_DURATION_MS + (wordCount - 1) * POP_IN_STAGGER_MS;

const cascade = () => document.querySelector(".pop-in");

const outgoingLabel = () => document.querySelector(".pop-out");

const shimmerText = () => document.querySelector(".shimmer")?.textContent;

const accessibleText = () =>
  Array.from(document.body.querySelectorAll("*"))
    .flatMap((element) =>
      Array.from(element.childNodes).filter(
        (node) => node.nodeType === Node.TEXT_NODE && !element.closest("[aria-hidden='true']"),
      ),
    )
    .map(({ textContent }) => textContent ?? "")
    .join("")
    .trim();

const preferReducedMotion = () =>
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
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

    await vi.advanceTimersByTimeAsync(holdMs(3) - 1);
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

    await vi.advanceTimersByTimeAsync(holdMs(3));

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
    await vi.advanceTimersByTimeAsync(PARTWAY_MS);

    await rerender({
      text: "Needs access to GitHub",
      changeKey: "blocked:connection:github",
      shimmer: true,
    });
    await tick();
    await vi.advanceTimersByTimeAsync(holdMs(4) - PARTWAY_MS);

    expect(cascade()).toBeNull();
    expect(shimmerText()).toBe("Needs access to GitHub");
  });

  it("keeps only the incoming label in the accessibility tree and in flow during a swap", async () => {
    const { rerender } = render(PopInLine, { text: "Thinking…", changeKey: "pending" });

    await rerender({ text: "Tracing module 32.", changeKey: "heading" });
    await tick();

    expect(cascade()?.getAttribute("aria-hidden")).toBe("true");
    expect(outgoingLabel()?.getAttribute("aria-hidden")).toBe("true");
    expect(outgoingLabel()?.classList.contains("absolute")).toBe(true);
    expect(cascade()?.classList.contains("absolute")).toBe(false);
    expect(accessibleText()).toBe("Tracing module 32.");
  });

  it("swaps instantly when the reader prefers reduced motion", async () => {
    preferReducedMotion();

    const { rerender } = render(PopInLine, {
      text: "Thinking…",
      changeKey: "pending",
      shimmer: true,
    });

    await rerender({ text: "Tracing module 32.", changeKey: "heading", shimmer: true });
    await tick();

    expect(cascade()).toBeNull();
    expect(outgoingLabel()).toBeNull();
    expect(shimmerText()).toBe("Tracing module 32.");
    expect(accessibleText()).toBe("Tracing module 32.");
  });
});
