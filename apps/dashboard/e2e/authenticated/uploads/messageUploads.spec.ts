import { expect } from "@playwright/test";
import { attachFile, conversationWith, isolatedTest, testImagePath } from "$e2e/fixtures";

const test = isolatedTest;

test.describe("File uploads in messages", () => {
  test("admin can send a message with an image", async ({ adminPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const editor = adminPage.locator('[contenteditable="true"]');
    await editor.click();

    const attachButton = adminPage.getByRole("button", { name: "Attach" });
    await attachFile({ page: adminPage, filePath: testImagePath, attachButton });

    // Wait for upload to finish — send button becomes enabled when no placeholders remain
    const sendButton = adminPage.getByTestId("sendMessageButton");
    await expect(sendButton).toBeEnabled();

    await sendButton.click();

    await expect(adminPage.getByRole("img", { name: "gooseProfile.png" }).last()).toBeVisible();
  });

  test("recipient can see uploaded image", async ({ adminPage, userPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: adminPage,
    });

    const editor = adminPage.locator('[contenteditable="true"]');
    await editor.click();

    const attachButton = adminPage.getByRole("button", { name: "Attach" });
    await attachFile({ page: adminPage, filePath: testImagePath, attachButton });

    const sendButton = adminPage.getByTestId("sendMessageButton");
    await expect(sendButton).toBeEnabled();

    await sendButton.click();

    await expect(adminPage.getByRole("img", { name: "gooseProfile.png" }).last()).toBeVisible();

    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: userPage,
    });

    await expect(userPage.getByRole("img", { name: "gooseProfile.png" }).last()).toBeVisible();
  });
});
