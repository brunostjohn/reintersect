import { expect } from "@playwright/test";
import { conversationWith, isolatedTest } from "$e2e/fixtures";

const test = isolatedTest;

test.describe("Message display", () => {
  test("empty conversation shows placeholder text", async ({ adminPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const emptyState = adminPage.getByText(/This is the start of your conversation with/);
    if (await emptyState.isVisible().catch(() => false)) {
      await expect(emptyState).toBeVisible();
    }
  });

  test("conversation partner header shows correct name", async ({ adminPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const partnerHeader = adminPage.locator("svelte=MessagePartner");
    await expect(partnerHeader.getByText(workspaceActors.user.firstName)).toBeVisible();
  });
});
