import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ButtonTest from "./Button.test.svelte";

const MENUS = [
  { trigger: "Lone menu", action: "Lone action" },
  { trigger: "Custom menu", action: "Custom action" },
  { trigger: "Area menu", action: "Area action" },
];

afterEach(cleanup);

describe("DropdownContextMenu.Button", () => {
  it.each(MENUS)(
    "renders $trigger once while its dropdown is open",
    async ({ trigger, action }) => {
      render(ButtonTest);

      await fireEvent.click(screen.getByRole("button", { name: trigger }));

      expect(await screen.findByRole("menuitem", { name: action })).toBeTruthy();

      const triggers = screen.getAllByRole("button", { name: trigger });
      expect(triggers).toHaveLength(1);
      expect(triggers[0]?.getAttribute("aria-expanded")).toBe("true");
    },
  );

  it.each(MENUS)(
    "returns focus to $trigger when Escape closes its dropdown",
    async ({ trigger, action }) => {
      render(ButtonTest);

      const button = screen.getByRole("button", { name: trigger });
      button.focus();
      await fireEvent.click(button);
      const item = await screen.findByRole("menuitem", { name: action });

      await fireEvent.keyDown(item, { key: "Escape" });

      await waitFor(() => {
        expect(screen.queryByRole("menuitem", { name: action })).toBeNull();
        expect(document.activeElement).toBe(button);
      });
      expect(screen.getAllByRole("button", { name: trigger })).toHaveLength(1);
    },
  );
});
