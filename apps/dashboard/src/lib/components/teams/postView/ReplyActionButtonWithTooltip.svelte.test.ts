import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReplyActionButtonWithTooltipTestHost from "$lib/components/teams/postView/ReplyActionButtonWithTooltipTestHost.svelte";

const setTouchOnly = (matches: boolean) => {
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    addEventListener: vi.fn(),
    addListener: vi.fn(),
    dispatchEvent: vi.fn(),
    matches,
    media: query,
    onchange: null,
    removeEventListener: vi.fn(),
    removeListener: vi.fn(),
  }));
};

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  setTouchOnly(false);
});

describe("ReplyActionButtonWithTooltip", () => {
  it("shows its tooltip after hovering with a mouse", async () => {
    render(ReplyActionButtonWithTooltipTestHost);

    const trigger = screen.getByRole("button", { name: "More options" });
    await fireEvent.pointerMove(trigger, { pointerType: "mouse" });
    await vi.advanceTimersByTimeAsync(700);

    expect(screen.getByText("More options")).toBeInstanceOf(HTMLElement);
  });

  it("keeps dropdown trigger attachments and opens the dropdown on click", async () => {
    render(ReplyActionButtonWithTooltipTestHost);

    expect(screen.getByTestId("attachment-state").textContent).toContain("attached");
    await fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("Menu action")).toBeInstanceOf(HTMLElement);
  });

  it("never shows the tooltip on touch-only devices, even via tap focus", async () => {
    setTouchOnly(true);
    render(ReplyActionButtonWithTooltipTestHost);
    const trigger = screen.getByRole("button");

    await fireEvent.focus(trigger);
    await vi.advanceTimersByTimeAsync(700);
    expect(screen.queryByText("More options")).toBeNull();

    await fireEvent.click(trigger);

    expect(screen.getByText("Menu action")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByText("More options")).toBeNull();
  });
});
