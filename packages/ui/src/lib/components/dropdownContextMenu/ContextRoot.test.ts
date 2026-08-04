import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ContextRootTest from "./ContextRoot.test.svelte";

const createPointerEvent = (type: string, pointerType: "pen" | "touch") => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 20,
  });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DropdownContextMenu.ContextRoot", () => {
  it("leaves the native context menu untouched when shouldOpen rejects the target", async () => {
    const shouldOpen = vi.fn(() => false);
    const onOpenChange = vi.fn();
    render(ContextRootTest, { shouldOpen, onOpenChange });

    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 20,
    });
    screen.getByTestId("context-target").dispatchEvent(event);
    await Promise.resolve();

    expect(shouldOpen).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByText("Custom action")).toBeNull();
  });

  it("opens the custom context menu when shouldOpen accepts the target", async () => {
    const onOpenChange = vi.fn();
    render(ContextRootTest, { shouldOpen: () => true, onOpenChange });

    await fireEvent.contextMenu(screen.getByTestId("context-target"), {
      clientX: 10,
      clientY: 20,
    });

    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(await screen.findByText("Custom action")).toBeInstanceOf(HTMLElement);
  });

  it("captures and opens an accepted touch long-press", async () => {
    const shouldOpen = vi.fn(() => true);
    const onOpenChange = vi.fn();
    render(ContextRootTest, { shouldOpen, onOpenChange });

    screen.getByTestId("context-target").dispatchEvent(createPointerEvent("pointerdown", "touch"));
    await vi.advanceTimersByTimeAsync(700);

    expect(shouldOpen).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(await screen.findByText("Custom action")).toBeInstanceOf(HTMLElement);
  });

  it("keeps the invocation until the menu content unmounts, then clears it", async () => {
    const invocationState = () => screen.getByTestId("invocation-state").textContent;
    render(ContextRootTest, { shouldOpen: () => true });

    expect(invocationState()).toBe("cleared");

    await fireEvent.contextMenu(screen.getByTestId("context-target"), {
      clientX: 10,
      clientY: 20,
    });
    expect(await screen.findByText("Custom action")).toBeInstanceOf(HTMLElement);
    expect(invocationState()).toBe("captured");

    await fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await waitFor(() => expect(screen.queryByText("Custom action")).toBeNull());
    expect(invocationState()).toBe("cleared");
  });

  it("leaves a rejected pen long-press to the native menu", async () => {
    const shouldOpen = vi.fn(() => false);
    const onOpenChange = vi.fn();
    render(ContextRootTest, { shouldOpen, onOpenChange });

    const event = createPointerEvent("pointerdown", "pen");
    screen.getByTestId("context-target").dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(700);

    expect(shouldOpen).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
