import type { TerminalKeyTarget } from "./types.ts";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TerminalKeyBar from "./TerminalKeyBar.svelte";

const createTarget = (applicationCursorKeys = false) => {
  const state = $state({ sticky: false });
  const input = vi.fn<(sequence: string) => void>();
  const paste = vi.fn<() => void>();
  const target: TerminalKeyTarget = {
    get stickyCtrl() {
      return state.sticky;
    },
    applicationCursorKeys,
    input,
    toggleStickyCtrl: () => {
      state.sticky = !state.sticky;
    },
    paste,
  };

  return { target, input, paste };
};

afterEach(() => {
  cleanup();
});

describe("TerminalKeyBar", () => {
  it("toggles sticky Ctrl and reflects it through aria-pressed", async () => {
    const { target } = createTarget();
    render(TerminalKeyBar, { terminal: target });
    const ctrl = screen.getByRole("button", { name: "Ctrl" });

    expect(ctrl.getAttribute("aria-pressed")).toBe("false");

    await fireEvent.click(ctrl);
    expect(ctrl.getAttribute("aria-pressed")).toBe("true");
  });

  it("sends ^C as the interrupt character", async () => {
    const { target, input } = createTarget();
    render(TerminalKeyBar, { terminal: target });

    await fireEvent.click(screen.getByRole("button", { name: "Control C" }));

    expect(input).toHaveBeenCalledWith("\x03");
  });

  it("sends escape and tab", async () => {
    const { target, input } = createTarget();
    render(TerminalKeyBar, { terminal: target });

    await fireEvent.click(screen.getByRole("button", { name: "Escape" }));
    await fireEvent.click(screen.getByRole("button", { name: "Tab" }));

    expect(input.mock.calls).toEqual([["\x1b"], ["\t"]]);
  });

  it("picks arrow sequences from the cursor key mode", async () => {
    const normal = createTarget(false);
    const { unmount } = render(TerminalKeyBar, { terminal: normal.target });
    await fireEvent.click(screen.getByRole("button", { name: "Up arrow" }));
    expect(normal.input).toHaveBeenCalledWith("\x1b[A");
    unmount();

    const application = createTarget(true);
    render(TerminalKeyBar, { terminal: application.target });
    await fireEvent.click(screen.getByRole("button", { name: "Left arrow" }));
    expect(application.input).toHaveBeenCalledWith("\x1bOD");
  });

  it("pastes through the target", async () => {
    const { target, paste } = createTarget();
    render(TerminalKeyBar, { terminal: target });

    await fireEvent.click(screen.getByRole("button", { name: "Paste" }));

    expect(paste).toHaveBeenCalledTimes(1);
  });

  it("keeps focus in the terminal on pointer down", async () => {
    const { target } = createTarget();
    render(TerminalKeyBar, { terminal: target });

    const notPrevented = await fireEvent.pointerDown(screen.getByRole("button", { name: "Tab" }));

    expect(notPrevented).toBe(false);
  });

  it("disables every key while not connected", () => {
    const { target } = createTarget();
    render(TerminalKeyBar, { terminal: target, disabled: true });

    for (const button of screen.getAllByRole("button"))
      expect(button).toHaveProperty("disabled", true);
  });
});
