import { tick } from "svelte";
import { expect, test, vi } from "vitest";
import { SidebarInteraction } from "./sidebarInteraction.svelte";

test.each([false, true])(
  "retains the focus hold after pointer leave only when focus is visible (%s)",
  (focusVisible) => {
    const interaction = new SidebarInteraction();
    const node = document.createElement("div");
    const row = document.createElement("button");
    node.append(row);
    document.body.append(node);
    const matches = vi.spyOn(row, "matches").mockReturnValue(focusVisible);
    const detach = interaction.attach(node);

    try {
      node.dispatchEvent(new Event("pointerenter"));
      row.focus();
      expect(interaction.paused).toBe(true);

      node.dispatchEvent(new Event("pointerleave"));
      expect(interaction.paused).toBe(focusVisible);
      expect(matches).toHaveBeenCalledWith(":focus-visible");
    } finally {
      detach();
      matches.mockRestore();
      node.remove();
    }
  },
);

test("releases keyboard focus when a pointer-focused row replaces it", () => {
  const interaction = new SidebarInteraction();
  const node = document.createElement("div");
  const keyboardRow = document.createElement("button");
  const pointerRow = document.createElement("button");
  node.append(keyboardRow, pointerRow);
  document.body.append(node);
  const keyboardMatches = vi.spyOn(keyboardRow, "matches").mockReturnValue(true);
  const pointerMatches = vi.spyOn(pointerRow, "matches").mockReturnValue(false);
  const detach = interaction.attach(node);

  try {
    keyboardRow.focus();
    expect(interaction.paused).toBe(true);

    pointerRow.focus();
    expect(interaction.paused).toBe(false);
  } finally {
    detach();
    keyboardMatches.mockRestore();
    pointerMatches.mockRestore();
    node.remove();
  }
});

test("releases the focus hold when the focused row is removed without focusout", async () => {
  const interaction = new SidebarInteraction();
  const node = document.createElement("div");
  const row = document.createElement("button");
  node.append(row);
  document.body.append(node);
  const detach = interaction.attach(node);

  try {
    row.focus();
    expect(interaction.paused).toBe(true);

    node.addEventListener("focusout", (event) => event.stopImmediatePropagation(), {
      capture: true,
    });
    row.remove();
    await tick();
    expect(interaction.paused).toBe(false);
  } finally {
    detach();
    node.remove();
  }
});

test("keeps the pointer hold after focus leaves and clears both holds on detach", async () => {
  const interaction = new SidebarInteraction();
  const node = document.createElement("div");
  const row = document.createElement("button");
  node.append(row);
  document.body.append(node);
  const detach = interaction.attach(node);

  try {
    node.dispatchEvent(new Event("pointerenter"));
    row.focus();
    row.remove();
    await tick();
    expect(interaction.paused).toBe(true);

    node.dispatchEvent(new Event("pointerleave"));
    expect(interaction.paused).toBe(false);

    node.dispatchEvent(new Event("pointerenter"));
    detach();
    expect(interaction.paused).toBe(false);
  } finally {
    detach();
    node.remove();
  }
});
