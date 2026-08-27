import { expect, type Page } from "@playwright/test";
import { seededTest as test } from "$e2e/fixtures";
import {
  conversationListRow,
  messageActionButton,
  SHARED_ACTIVE_ID,
  SHARED_ACTIVE_URL,
  shareAccessRow,
  shareCommitButton,
  sharePill,
  shareSearchInput,
  stopSharingButton,
} from "./helpers";

const messageRows = (page: Page) => page.locator("[data-permalink-ring]");

const openSeededConversation = async (page: Page) => {
  await page.goto(SHARED_ACTIVE_URL, { waitUntil: "load" });
  await expect(messageRows(page)).toHaveCount(4, { timeout: 15_000 });

  return messageRows(page);
};

test.describe("seeded shared conversation", () => {
  test("owner sees attribution, access list, pills, and tail guards", async ({ adminPage }) => {
    const rows = await openSeededConversation(adminPage);

    await expect(rows.nth(0).getByText("Bruno St John", { exact: true })).toBeVisible();
    await expect(rows.nth(2).getByText("Fabia Becaus", { exact: true })).toBeVisible();

    await sharePill(adminPage).click();
    await expect(shareAccessRow(adminPage, "Bruno St John")).toContainText("Owner");
    await expect(stopSharingButton(adminPage, "Fabia Becaus")).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(shareCommitButton(adminPage)).toHaveCount(0);

    const seededUserPill = rows
      .nth(0)
      .getByRole("button", { name: "Add 👍 reaction. 1 person has reacted.", exact: true });
    await expect(seededUserPill).toBeVisible();
    await expect(seededUserPill).toHaveAttribute("aria-pressed", "false");

    const ownPill = rows
      .nth(3)
      .getByRole("button", { name: "Remove 🎉 reaction. 2 people have reacted.", exact: true });
    await expect(ownPill).toBeVisible();
    await expect(ownPill).toHaveAttribute("aria-pressed", "true");

    await expect(
      rows
        .nth(3)
        .getByRole("button", { name: "Add ❤️ reaction. 1 person has reacted.", exact: true }),
    ).toBeVisible();

    await expect(
      messageActionButton(rows.nth(0).locator("svelte=AgentMessageReactions"), "Add reaction"),
    ).toBeVisible();
    await expect(
      messageActionButton(rows.nth(0).getByTestId("userMessageActions"), "Add reaction"),
    ).toHaveCount(0);
    await expect(
      messageActionButton(rows.nth(1).getByTestId("assistantMessageActions"), "Add reaction"),
    ).toHaveCount(1);

    await expect(messageActionButton(rows.nth(0), "Edit")).toHaveCount(0);
    await expect(messageActionButton(rows.nth(2), "Edit")).toHaveCount(0);
    await expect(messageActionButton(rows.nth(3), "Regenerate")).toHaveCount(1);
  });

  test("clicking copy no longer pins the hover action row", async ({ adminPage }) => {
    const rows = await openSeededConversation(adminPage);

    const actionsRow = rows.nth(1).getByTestId("assistantMessageActions");
    await rows.nth(1).hover();
    await expect(actionsRow).toHaveCSS("opacity", "1");

    await messageActionButton(actionsRow, "Copy").click();
    await adminPage.mouse.move(0, 0);
    await expect(actionsRow).toHaveCSS("opacity", "0");
  });

  test("grantee sees own pills, gated menus, and own-tail permissions", async ({ userPage }) => {
    const rows = await openSeededConversation(userPage);

    const ownReaction = rows
      .nth(0)
      .getByRole("button", { name: "Remove 👍 reaction. 1 person has reacted.", exact: true });
    await expect(ownReaction).toBeVisible();
    await expect(ownReaction).toHaveAttribute("aria-pressed", "true");

    await sharePill(userPage).click();
    await expect(shareSearchInput(userPage)).toHaveCount(0);
    await expect(shareCommitButton(userPage)).toHaveCount(0);
    await expect(shareAccessRow(userPage, "Fabia Becaus")).toBeVisible();
    await expect(
      shareAccessRow(userPage, "Fabia Becaus").getByRole("button", { name: "Leave" }),
    ).toBeVisible();
    await userPage.keyboard.press("Escape");

    await expect(messageActionButton(rows.nth(2), "Edit")).toHaveCount(1);
    await expect(messageActionButton(rows.nth(0), "Edit")).toHaveCount(0);

    await userPage.goto("/agents/all?filter=sharedWithMe", { waitUntil: "load" });

    const row = conversationListRow(userPage, SHARED_ACTIVE_ID);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.getByRole("button", { name: "Conversation actions" }).click();

    await expect(userPage.getByRole("menuitem", { name: "Share", exact: true })).toBeVisible();
    await expect(userPage.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
    await expect(userPage.getByRole("menuitem", { name: "Make a copy" })).toBeVisible();
    await expect(userPage.getByRole("menuitem", { name: "Mute notifications" })).toBeVisible();
    await expect(userPage.getByRole("menuitem", { name: "Rename" })).toHaveCount(0);
    await expect(userPage.getByRole("menuitem", { name: "Delete", exact: true })).toHaveCount(0);
    await userPage.keyboard.press("Escape");
  });
});
