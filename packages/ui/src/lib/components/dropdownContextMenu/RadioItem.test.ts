import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RadioItemTest from "./RadioItem.test.svelte";

type MenuMode = "contextMenu" | "dropdownMenu";

const modes: MenuMode[] = ["contextMenu", "dropdownMenu"];

const openProps = (mode: MenuMode) => ({
  contextMenuOpen: mode === "contextMenu",
  dropdownOpen: mode === "dropdownMenu",
});

afterEach(cleanup);

describe.each(modes)("DropdownContextMenu.RadioItem in a %s", (mode) => {
  it("exposes and updates the selected value", async () => {
    render(RadioItemTest, openProps(mode));

    const all = await screen.findByRole("menuitemradio", { name: "All activity" });
    const relevant = await screen.findByRole("menuitemradio", { name: "Relevant activity" });

    expect(all.getAttribute("aria-checked")).toBe("false");
    expect(relevant.getAttribute("aria-checked")).toBe("true");

    await fireEvent.click(all);

    expect(all.getAttribute("aria-checked")).toBe("true");
    expect(relevant.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByTestId("selected-value").textContent).toBe("all");
  });
});
