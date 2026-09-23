import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RadioItemTest from "./RadioItem.test.svelte";

type MenuMode = "contextMenu" | "dropdownMenu";

const modes: MenuMode[] = ["contextMenu", "dropdownMenu"];

const openProps = (mode: MenuMode) => ({
  contextMenuOpen: mode === "contextMenu",
  dropdownOpen: mode === "dropdownMenu",
});

const stubPhoneViewport = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("767"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

  it("names the item from aria-label when one is given", async () => {
    render(RadioItemTest, openProps(mode));

    const mentions = await screen.findByRole("menuitemradio", { name: "Mentions only" });

    expect(mentions.textContent?.trim()).toBe("Mentions");
  });
});

describe("DropdownContextMenu.RadioItem in a phone sheet", () => {
  it("forwards aria-label to the native radio and selects through it", async () => {
    stubPhoneViewport();
    render(RadioItemTest, { mobileAccessibleLabel: "Activity filter" });

    await fireEvent.click(screen.getByRole("button", { name: "Filter activity" }));
    await screen.findByRole("dialog", { name: "Activity filter" });

    const mentions = await screen.findByRole("radio", { name: "Mentions only" });
    const relevant = await screen.findByRole("radio", { name: "Relevant activity" });

    expect((relevant as HTMLInputElement).checked).toBe(true);

    await fireEvent.click(mentions);

    expect(screen.getByTestId("selected-value").textContent).toBe("mentions");
  });
});
