import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ItemTest from "./Item.test.svelte";

type MenuMode = "contextMenu" | "dropdownMenu";

const modes: MenuMode[] = ["contextMenu", "dropdownMenu"];

const openProps = (mode: MenuMode) => ({
  contextMenuOpen: mode === "contextMenu",
  dropdownOpen: mode === "dropdownMenu",
});

const modeDisabledProps = (mode: MenuMode, value: boolean) => {
  if (mode === "contextMenu") {
    return { contextMenuDisabled: value };
  }

  return { dropdownDisabled: value };
};

const modeCloseProps = (mode: MenuMode, value: boolean) => {
  if (mode === "contextMenu") {
    return { contextMenuCloseOnSelect: value };
  }

  return { dropdownCloseOnSelect: value };
};

afterEach(cleanup);

describe.each(modes)("DropdownContextMenu.Item in a %s", (mode) => {
  it("renders an item gated to the active mode", async () => {
    const gatingProps = mode === "contextMenu" ? { onlyContextMenu: true } : { onlyDropdown: true };

    render(ItemTest, { mode, ...openProps(mode), ...gatingProps });

    expect(await screen.findByRole("menuitem", { name: "Action" })).toBeTruthy();
  });

  it("does not render an item gated to the other mode", () => {
    const gatingProps = mode === "contextMenu" ? { onlyDropdown: true } : { onlyContextMenu: true };

    render(ItemTest, { mode, ...openProps(mode), ...gatingProps });

    expect(screen.queryByRole("menuitem", { name: "Action" })).toBeNull();
  });

  it("applies the shared disabled state", async () => {
    const onSelect = vi.fn();
    render(ItemTest, { mode, ...openProps(mode), disabled: true, onSelect });

    const item = await screen.findByRole("menuitem", { name: "Action" });
    expect(item.hasAttribute("data-disabled")).toBe(true);

    await fireEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("allows its mode-specific disabled state to override the shared state", async () => {
    render(ItemTest, {
      mode,
      ...openProps(mode),
      disabled: true,
      ...modeDisabledProps(mode, false),
    });

    const item = await screen.findByRole("menuitem", { name: "Action" });
    expect(item.hasAttribute("data-disabled")).toBe(false);
  });

  it("applies the shared closeOnSelect state", async () => {
    const onSelect = vi.fn();
    render(ItemTest, { mode, ...openProps(mode), closeOnSelect: false, onSelect });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Action" }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.getByTestId("open-state").textContent).toContain("true");
  });

  it("allows its mode-specific closeOnSelect state to override the shared state", async () => {
    const onSelect = vi.fn();
    render(ItemTest, {
      mode,
      ...openProps(mode),
      closeOnSelect: false,
      ...modeCloseProps(mode, true),
      onSelect,
    });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Action" }));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.getByTestId("open-state").textContent).toContain("false");
  });

  it("describes the item with the supplied element id", async () => {
    render(ItemTest, { mode, ...openProps(mode), describedBy: "reason-1" });

    const item = await screen.findByRole("menuitem", { name: "Action" });
    expect(item.getAttribute("aria-describedby")).toBe("reason-1");
  });

  it("leaves the item undescribed when no id is supplied", async () => {
    render(ItemTest, { mode, ...openProps(mode) });

    const item = await screen.findByRole("menuitem", { name: "Action" });
    expect(item.hasAttribute("aria-describedby")).toBe(false);
  });
});
