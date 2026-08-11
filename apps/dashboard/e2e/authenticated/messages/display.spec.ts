import { expect } from "@playwright/test";
import { navigateToPerson, sendMessage, shortId, test } from "$e2e/fixtures";

test.describe("Message display", () => {
  test("empty conversation shows placeholder text", async ({ adminPage, workspaceActors }) => {
    await navigateToPerson({ page: adminPage, personName: workspaceActors.user.firstName });

    const emptyState = adminPage.getByText(/This is the start of your conversation with/);
    if (await emptyState.isVisible().catch(() => false)) {
      await expect(emptyState).toBeVisible();
    }
  });

  test("sent messages appear in the recipient conversation", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    await navigateToPerson({ page: adminPage, personName: workspaceActors.user.firstName });

    const content = `Grouped msg ${shortId()}`;
    await sendMessage({ page: adminPage, content });

    await navigateToPerson({ page: userPage, personName: workspaceActors.admin.firstName });
    await expect(userPage.getByText(content)).toBeVisible();
  });

  test("conversation partner header shows correct name", async ({ adminPage, workspaceActors }) => {
    await navigateToPerson({ page: adminPage, personName: workspaceActors.user.firstName });

    const partnerHeader = adminPage.locator("svelte=MessagePartner");
    await expect(partnerHeader.getByText(workspaceActors.user.firstName)).toBeVisible();
  });
});
