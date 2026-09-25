import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CheckboxItemTest from "./CheckboxItem.test.svelte";

type MenuMode = "contextMenu" | "dropdownMenu";

const modes: MenuMode[] = ["contextMenu", "dropdownMenu"];

const openProps = (mode: MenuMode) => ({
  contextMenuOpen: mode === "contextMenu",
  dropdownOpen: mode === "dropdownMenu",
});

afterEach(() => {
  cleanup();
});

describe.each(modes)("DropdownContextMenu.CheckboxItem in a %s", (mode) => {
  it("renders the check indicator after the label", async () => {
    render(CheckboxItemTest, openProps(mode));

    const item = await screen.findByRole("menuitemcheckbox", { name: "Subscribed" });
    const indicator = item.lastElementChild;

    expect(item.firstElementChild).toBe(screen.getByTestId("checkbox-label"));
    expect(indicator?.getAttribute("data-slot")).toBe("checkbox-indicator");
    expect(indicator?.classList.contains("ml-auto")).toBe(true);
    expect(indicator?.classList.contains("pl-3")).toBe(true);
    expect(indicator?.querySelector("svg")).not.toBeNull();
  });

  it("toggles aria-checked", async () => {
    render(CheckboxItemTest, openProps(mode));

    const item = await screen.findByRole("menuitemcheckbox", { name: "Subscribed" });

    expect(item.getAttribute("aria-checked")).toBe("false");

    await fireEvent.click(item);

    expect(item.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("subscribed").textContent).toBe("true");
  });
});
