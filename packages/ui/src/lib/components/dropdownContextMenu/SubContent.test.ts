import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import SubContentTest from "./SubContent.test.svelte";

afterEach(cleanup);

const openSubmenu = async () => {
  const trigger = await screen.findByRole("menuitem", { name: "Mute notifications" });
  const rootContent = trigger.closest('[role="menu"]');
  if (!(rootContent instanceof HTMLElement)) throw new Error("Root menu content was not rendered");

  await fireEvent.click(trigger);

  const submenuItem = await screen.findByRole("menuitem", { name: "One hour" });
  const submenuContent = submenuItem.closest('[role="menu"]');
  if (!(submenuContent instanceof HTMLElement)) throw new Error("Submenu was not rendered");

  return { rootContent, submenuContent, submenuItem, trigger };
};

const clickWithPointer = async (target: HTMLElement) => {
  await fireEvent.pointerDown(target, { button: 0, pointerType: "mouse" });
  await fireEvent.pointerUp(target, { button: 0, pointerType: "mouse" });
  await fireEvent.click(target);
};

describe("DropdownContextMenu.SubContent", () => {
  it("sizes menu surfaces from content and reserves space before submenu chevrons", async () => {
    render(SubContentTest);

    await fireEvent.click(screen.getByRole("button", { name: "Dropdown menu" }));
    const { rootContent, submenuContent, trigger } = await openSubmenu();
    const chevronColumn = trigger.querySelector("svg")?.parentElement;

    expect(rootContent.classList.contains("w-max")).toBe(true);
    expect(submenuContent.classList.contains("w-max")).toBe(true);
    expect(chevronColumn?.classList.contains("pl-4")).toBe(true);
  });

  it("keeps dropdown submenus in the unclipped Bits menu tree", async () => {
    render(SubContentTest);

    await fireEvent.click(screen.getByRole("button", { name: "Dropdown menu" }));
    const { rootContent, submenuItem } = await openSubmenu();

    expect(rootContent.contains(submenuItem)).toBe(true);
    expect(rootContent.classList.contains("overflow-hidden")).toBe(false);
  });

  it("keeps context submenus in the unclipped Bits menu tree", async () => {
    render(SubContentTest);

    await fireEvent.contextMenu(screen.getByTestId("context-target"), {
      clientX: 10,
      clientY: 20,
    });
    const { rootContent, submenuItem } = await openSubmenu();

    expect(rootContent.contains(submenuItem)).toBe(true);
    expect(rootContent.classList.contains("overflow-hidden")).toBe(false);
  });

  it("selects context submenu items", async () => {
    const onSelect = vi.fn();
    render(SubContentTest, { closeOnSelect: false, onSelect });

    await fireEvent.contextMenu(screen.getByTestId("context-target"), {
      clientX: 10,
      clientY: 20,
    });
    const { submenuItem } = await openSubmenu();
    await clickWithPointer(submenuItem);

    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("highlights context submenu items on pointer movement", async () => {
    render(SubContentTest);

    await fireEvent.contextMenu(screen.getByTestId("context-target"), {
      clientX: 10,
      clientY: 20,
    });
    const { submenuItem } = await openSubmenu();
    await fireEvent.pointerMove(submenuItem, { pointerType: "mouse" });

    expect(submenuItem.hasAttribute("data-highlighted")).toBe(true);
  });
});
