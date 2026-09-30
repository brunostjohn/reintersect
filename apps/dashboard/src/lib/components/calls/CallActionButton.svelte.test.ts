import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CallActionButtonTestHost from "./CallActionButtonTestHost.svelte";

vi.mock("$lib/hooks/isMac.svelte", () => ({ optionOrAlt: "⌥" }));

afterEach(() => {
  cleanup();
});

describe("CallActionButton", () => {
  it("renders nothing while the calls flag is off", () => {
    render(CallActionButtonTestHost, { enabled: false, onRequest: vi.fn() });

    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    { label: "Start a call", live: false },
    { label: "Join the call · 3 in it", live: true },
  ])("labels the button $label", ({ label, live }) => {
    render(CallActionButtonTestHost, { label, live, onRequest: vi.fn() });

    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });

  it("opens the menu on a plain press", async () => {
    const onRequest = vi.fn();
    render(CallActionButtonTestHost, { onRequest });
    const button = screen.getByRole("button", { name: "Start a call" });

    await fireEvent.pointerDown(button, { button: 0, pointerType: "mouse" });

    expect(await screen.findByText("Schedule a call…")).toBeTruthy();
    expect(onRequest).not.toHaveBeenCalled();
  });

  it("joins straight in on alt-click without opening the menu", async () => {
    const onRequest = vi.fn();
    render(CallActionButtonTestHost, { onRequest });
    const button = screen.getByRole("button", { name: "Start a call" });

    await fireEvent.pointerDown(button, { button: 0, pointerType: "mouse", altKey: true });
    await fireEvent.click(button, { altKey: true });

    expect(onRequest).toHaveBeenCalledWith({ skipPreview: true });
    expect(screen.queryByText("Schedule a call…")).toBeNull();
  });
});
