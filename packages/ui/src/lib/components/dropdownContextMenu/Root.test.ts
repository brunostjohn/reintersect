import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NestedRootTest from "./Root.nested.test.svelte";
import NestedContextRootTest from "./Root.nestedContext.test.svelte";
import RootTest from "./Root.test.svelte";

type PointerType = "mouse" | "touch";

const createPointerEvent = (type: "pointerdown" | "pointerup", pointerType: PointerType) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    button: 0,
    cancelable: true,
    clientX: 10,
    clientY: 20,
  });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

const tap = async (target: HTMLElement, pointerType: PointerType) => {
  target.focus();
  target.dispatchEvent(createPointerEvent("pointerdown", pointerType));
  await vi.advanceTimersByTimeAsync(20);
  target.dispatchEvent(createPointerEvent("pointerup", pointerType));
  await fireEvent.click(target);
};

const openFirstMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "First menu" }));
  expect(screen.getByText("First action")).toBeInstanceOf(HTMLElement);
  await vi.advanceTimersByTimeAsync(20);
};

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe("DropdownContextMenu.Root", () => {
  it.each(["mouse", "touch"] as const)(
    "closes the previous menu when another trigger is tapped with %s",
    async (pointerType) => {
      const onFirstOpenChange = vi.fn();
      render(RootTest, { onFirstOpenChange });
      const firstTrigger = screen.getByRole("button", { name: "First menu" });
      await openFirstMenu();

      await tap(screen.getByRole("button", { name: "Second menu" }), pointerType);

      expect(screen.getByText("Second action")).toBeInstanceOf(HTMLElement);
      expect(screen.queryByText("First action")).toBeNull();
      expect(onFirstOpenChange).toHaveBeenCalledOnce();
      expect(onFirstOpenChange).toHaveBeenCalledWith(false);
      expect(document.activeElement).not.toBe(firstTrigger);
    },
  );

  it("closes the previous context menu when another dropdown opens", async () => {
    const onFirstContextOpenChange = vi.fn();
    render(RootTest, { onFirstContextOpenChange });

    await fireEvent.contextMenu(screen.getByRole("button", { name: "First menu" }));
    expect(screen.getByText("First action")).toBeInstanceOf(HTMLElement);

    await fireEvent.click(screen.getByRole("button", { name: "Second menu" }));

    expect(screen.getByText("Second action")).toBeInstanceOf(HTMLElement);
    await vi.waitFor(() => expect(screen.queryByText("First action")).toBeNull());
    expect(onFirstContextOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes the previous dropdown when another context menu opens", async () => {
    const onFirstOpenChange = vi.fn();
    render(RootTest, { onFirstOpenChange });
    await openFirstMenu();

    await fireEvent.contextMenu(screen.getByRole("button", { name: "Second menu" }));

    expect(screen.getByText("Second action")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByText("First action")).toBeNull();
    expect(onFirstOpenChange).toHaveBeenCalledWith(false);
  });

  it("allows simultaneous menus when exclusivity is disabled", async () => {
    render(RootTest, { exclusive: false });
    await openFirstMenu();

    await tap(screen.getByRole("button", { name: "Second menu" }), "touch");

    expect(screen.getByText("First action")).toBeInstanceOf(HTMLElement);
    expect(screen.getByText("Second action")).toBeInstanceOf(HTMLElement);
  });

  it("still closes when its own trigger is tapped", async () => {
    render(RootTest);
    await openFirstMenu();

    await fireEvent.click(screen.getByRole("button", { name: "First menu" }));

    expect(screen.queryByText("First action")).toBeNull();
  });

  it("still closes after a touch interaction outside", async () => {
    render(RootTest);
    await openFirstMenu();

    await tap(screen.getByTestId("outside"), "touch");

    expect(screen.queryByText("First action")).toBeNull();
  });

  it("still prevents a menu trigger from activating an ancestor link", () => {
    const onParentClick = vi.fn();
    render(RootTest, { onParentClick });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });

    screen.getByRole("button", { name: "First menu" }).dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("opens a nested dropdown declared inside another root's area", async () => {
    render(NestedRootTest);

    await fireEvent.click(screen.getByRole("button", { name: "Inner menu" }));

    expect(screen.getByText("Inner action")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByText("Outer action")).toBeNull();
  });

  it("lets a nested area keep a right click away from the outer menu", async () => {
    render(NestedContextRootTest);

    await fireEvent.contextMenu(screen.getByRole("button", { name: "Inner row" }));

    expect(screen.getByText("Inner action")).toBeInstanceOf(HTMLElement);
    expect(screen.queryByText("Outer action")).toBeNull();
  });
});
