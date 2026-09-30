import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import RecapSlotsHost from "./RecapSlotsHost.test.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("debrief slots", () => {
  it.each([
    ["lede", "Jump to 0:52 in the transcript", 4],
    ["annotation", "Jump to 1:18 in the transcript", 6],
  ] as const)("gives the %s the document's time chips and jump", async (slot, chip, seq) => {
    const onCite = vi.fn();

    render(RecapSlotsHost, { onCite });

    const summary = screen.getByRole("region", { name: "Call summary" });

    expect(screen.queryByRole("region", { name: "Transcript and chat" })).toBeNull();

    await fireEvent.click(within(screen.getByTestId(slot)).getByRole("button", { name: chip }));

    expect(onCite).toHaveBeenCalledWith(seq);
    expect(summary.isConnected).toBe(true);
    expect(screen.getByRole("region", { name: "Transcript and chat" })).toBeTruthy();
  });
});
