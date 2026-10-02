import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReasoningPeekHarness from "./ReasoningPeekHarness.test.svelte";
import { reasoningFixture } from "./reasoningFixtures";

const PROSE = "Only one of the three backgrounds is mine to set. The card owns the rest.";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const streaming = [
  { part: reasoningFixture({ text: PROSE, state: "streaming", startedAt: 0 }), partIndex: 4 },
] as const;
const settled = [
  { part: reasoningFixture({ text: PROSE, startedAt: 0, finishedAt: 6000 }), partIndex: 4 },
] as const;

const expanded = () => screen.getByRole("button").getAttribute("aria-expanded");

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Reasoning live peek", () => {
  it("closes when the thought settles even after the reader reopened the peek", async () => {
    const props = { conversationId: "peek-reopened", parts: streaming, shimmer: true };
    const view = render(ReasoningPeekHarness, props);

    expect(expanded()).toBe("true");

    await fireEvent.click(screen.getByRole("button"));
    await fireEvent.click(screen.getByRole("button"));

    expect(expanded()).toBe("true");

    await view.rerender({ ...props, parts: settled, shimmer: false });

    expect(expanded()).toBe("false");
  });

  it("keeps a thought opened after it settled open across a remount", async () => {
    const props = { conversationId: "peek-settled", parts: settled, shimmer: false };
    const view = render(ReasoningPeekHarness, props);

    expect(expanded()).toBe("false");

    await fireEvent.click(screen.getByRole("button"));
    await view.rerender({ ...props, visible: false });
    await view.rerender({ ...props, visible: true });

    expect(expanded()).toBe("true");
  });
});
