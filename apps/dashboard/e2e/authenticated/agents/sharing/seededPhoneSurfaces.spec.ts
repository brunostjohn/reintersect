import { expect } from "@playwright/test";
import { messageRows } from "$e2e/authenticated/agents/helpers";
import { seededTest as test } from "$e2e/fixtures";
import { SHARED_ACTIVE_URL, shareSearchInput } from "./helpers";

test.describe("seeded phone share surfaces", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "phone forks are chromium-only");

  test("share drawer and inline reaction trigger on a phone viewport", async ({ adminPage }) => {
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto(SHARED_ACTIVE_URL, { waitUntil: "load" });
    await expect(messageRows(adminPage)).toHaveCount(4, { timeout: 15_000 });

    await expect(
      messageRows(adminPage)
        .nth(0)
        .locator("svelte=AgentMessageReactions")
        .getByRole("button", { name: "Add reaction" }),
    ).toBeVisible();

    await adminPage.getByRole("button", { name: "Conversation actions" }).click();
    await adminPage
      .getByRole("dialog", { name: "Conversation actions", exact: true })
      .getByRole("button", { name: "Share", exact: true })
      .click();

    const accessDrawer = adminPage.getByRole("dialog", { name: "In this conversation" });
    await expect(accessDrawer).toBeVisible();
    await accessDrawer.getByRole("button", { name: "Add people or circles" }).click();
    await expect(accessDrawer).toHaveCount(0);

    const drawer = adminPage.getByRole("dialog", { name: "Share conversation" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("People and circles you add can read and reply")).toBeVisible();

    await shareSearchInput(adminPage).fill("Fabia");
    await expect(adminPage.getByRole("group", { name: "Already has access" })).toBeVisible();
    await expect(adminPage.getByRole("option", { name: "Fabia Becaus" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await shareSearchInput(adminPage).fill("Austin");
    await adminPage.getByRole("option", { name: "Austin Powers" }).click();
    await expect(shareSearchInput(adminPage)).toHaveValue("");

    const chip = drawer.locator("svelte=ShareSearchInput").getByText("Austin Powers");
    await expect(chip).toBeVisible();

    await drawer.getByRole("button", { name: "Remove Austin Powers" }).click();
    await expect(chip).toHaveCount(0);

    await adminPage.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  });
});
