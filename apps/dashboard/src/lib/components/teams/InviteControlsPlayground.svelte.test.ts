import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import { addMembersDialogState } from "./addMembersDialogState.svelte";
import InviteControlsPlayground from "./InviteControlsPlayground.svelte";

vi.mock("$lib/posthog", () => ({
  posthog: {
    _isIdentified: () => false,
    getFeatureFlagResult: () => undefined,
    onFeatureFlags: () => () => undefined,
  },
}));

afterEach(() => {
  cleanup();
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
});

test("circle actions can add and remove a favorite through the story Zero boundary", async () => {
  render(InviteControlsPlayground, { menu: true });

  await fireEvent.click(await screen.findByRole("menuitem", { name: "Add to favorites" }));
  await fireEvent.click(screen.getByRole("button", { name: "Circle actions" }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from favorites" }));
  await fireEvent.click(screen.getByRole("button", { name: "Circle actions" }));

  expect(await screen.findByRole("menuitem", { name: "Add to favorites" })).not.toBeNull();
});

test("invite story opens the circle member dialog state", async () => {
  render(InviteControlsPlayground);

  await fireEvent.click(screen.getByRole("button", { name: "Add members" }));

  expect(addMembersDialogState.open).toBe(true);
  expect(addMembersDialogState.slug).toBe("design");
});

test("notification choices update the circle actions story", async () => {
  render(InviteControlsPlayground, { menu: true });

  await fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Notifications" }), {
    key: "ArrowRight",
  });
  await fireEvent.click(await screen.findByRole("menuitemradio", { name: /Relevant activity/ }));
  await fireEvent.click(screen.getByRole("button", { name: "Circle actions" }));
  await fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Notifications" }), {
    key: "ArrowRight",
  });

  const selected = await screen.findByRole("menuitemradio", { name: /Relevant activity/ });
  expect(selected.getAttribute("aria-checked")).toBe("true");
});

test.each(["loading", "error", "empty"] as const)(
  "the %s invite story disables its unavailable action",
  (state) => {
    render(InviteControlsPlayground, { state });

    expect(screen.getByRole("button", { name: "Add members" }).hasAttribute("disabled")).toBe(true);
  },
);
