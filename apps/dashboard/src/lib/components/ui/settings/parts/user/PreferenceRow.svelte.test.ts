import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import PreferenceRow from "$lib/components/ui/settings/parts/user/PreferenceRow.svelte";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const OPTIONS = [
  { value: "enter", label: "Enter" },
  { value: "mod-enter", label: "Mod Enter" },
] as const;

const renderRow = (value: "enter" | "mod-enter", onChange = vi.fn()) => {
  const view = render(PreferenceRow, {
    props: {
      label: "Send messages with",
      description: "Shift + Enter always starts a new line",
      options: OPTIONS,
      value,
      onChange,
    },
  });

  return { onChange, view };
};

const trigger = () => screen.getByRole("combobox", { name: "Send messages with" });

const openSelect = () => fireEvent.keyDown(trigger(), { key: "Enter" });

afterEach(cleanup);

describe("PreferenceRow", () => {
  it("shows the current value in the trigger", () => {
    renderRow("enter");

    expect(trigger().textContent).toContain("Enter");
  });

  it("reports the other option when it is picked", async () => {
    const { onChange } = renderRow("enter");

    await openSelect();
    await fireEvent.pointerUp(await screen.findByRole("option", { name: "Mod Enter" }));

    expect(onChange).toHaveBeenCalledWith("mod-enter");
  });

  it("does not report a change when the current option is picked again", async () => {
    const { onChange } = renderRow("enter");

    await openSelect();
    await fireEvent.pointerUp(await screen.findByRole("option", { name: "Enter" }));

    expect(onChange).not.toHaveBeenCalled();
  });
});
