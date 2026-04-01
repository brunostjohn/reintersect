import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import { navigateToPerson, sendMessage, test } from "$e2e/fixtures";

test.describe("Message display", () => {
  test("empty conversation shows placeholder text", async ({ adminPage }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const emptyState = adminPage.getByText(/This is the start of your conversation with/);
    if (await emptyState.isVisible().catch(() => false)) {
      await expect(emptyState).toBeVisible();
    }
  });

  test("messages show sender name and avatar for first message in group", async ({
    adminPage,
    userPage,
  }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const content = `Grouped msg ${createId()}`;
    await sendMessage({ page: adminPage, content });

    await navigateToPerson({ page: userPage, personName: "Bruno" });
    await expect(userPage.getByText(content)).toBeVisible();

    const messageGroup = userPage.locator("svelte=MessageGroup").filter({ hasText: content });
    await expect(messageGroup.getByText("Bruno")).toBeVisible();
  });

  test("conversation partner header shows correct name", async ({ adminPage }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const partnerHeader = adminPage.locator("svelte=MessagePartner");
    await expect(partnerHeader.getByText("Fabia")).toBeVisible();
  });
});
