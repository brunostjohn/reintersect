import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExecuteActionButtonTestHost from "./ExecuteActionButtonTestHost.svelte";

vi.mock("$lib/hooks/isMac.svelte", () => ({ optionOrAlt: "⌥" }));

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

beforeEach(() => {
  vi.useFakeTimers();
  setTouchOnly(false);
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("ExecuteActionButton", () => {
  it("asks the intent to open the dialog on a plain click", async () => {
    const onRequest = vi.fn();
    render(ExecuteActionButtonTestHost, { onRequest });

    await fireEvent.click(screen.getByRole("button", { name: "Execute with agent" }));

    expect(onRequest).toHaveBeenCalledWith({ skipDialog: false });
  });

  it("skips the dialog when the modifier is held", async () => {
    const onRequest = vi.fn();
    render(ExecuteActionButtonTestHost, { onRequest });

    await fireEvent.click(screen.getByRole("button", { name: "Execute with agent" }), {
      altKey: true,
    });

    expect(onRequest).toHaveBeenCalledWith({ skipDialog: true });
  });

  it("stays focusable but marked disabled while blocked, and explains why on hover", async () => {
    const onRequest = vi.fn();
    render(ExecuteActionButtonTestHost, { onRequest, blockedReason: "Connect a provider first." });
    const button = screen.getByRole("button", { name: "Execute with agent" });

    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);

    await fireEvent.pointerMove(button, { pointerType: "mouse" });
    await vi.advanceTimersByTimeAsync(700);

    expect(screen.getByText("Connect a provider first.")).toBeInstanceOf(HTMLElement);
  });

  it("offers the modifier hint when it is ready", async () => {
    render(ExecuteActionButtonTestHost, { onRequest: vi.fn() });

    await fireEvent.pointerMove(screen.getByRole("button"), { pointerType: "mouse" });
    await vi.advanceTimersByTimeAsync(700);

    const hint = screen.getByText(/to skip the dialog/);
    expect(hint.textContent?.replace(/\s+/gu, " ").trim()).toBe("Hold ⌥ to skip the dialog");
    expect(hint.querySelector("kbd")?.textContent?.trim()).toBe("⌥");
  });
});
