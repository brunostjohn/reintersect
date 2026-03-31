import { createId } from "@paralleldrive/cuid2";
import { expect } from "@playwright/test";
import { navigateToPerson, sendMessage, test } from "$e2e/fixtures";

test.describe("Sending messages", () => {
  test("admin can send a message to a user", async ({ adminPage }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const content = `Hello from admin ${createId()}`;
    await sendMessage({ page: adminPage, content });

    await expect(adminPage.getByText(content)).toBeVisible();
  });

  test("user receives a message sent by admin", async ({ adminPage, userPage }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const content = `Cross-user msg ${createId()}`;
    await sendMessage({ page: adminPage, content });

    await navigateToPerson({ page: userPage, personName: "Bruno" });

    await expect(userPage.getByText(content)).toBeVisible();
  });

  test("both users can exchange messages", async ({ adminPage, userPage }) => {
    const adminMsg = `Admin says ${createId()}`;
    const userMsg = `User says ${createId()}`;

    await navigateToPerson({ page: adminPage, personName: "Fabia" });
    await sendMessage({ page: adminPage, content: adminMsg });

    await navigateToPerson({ page: userPage, personName: "Bruno" });
    await expect(userPage.getByText(adminMsg)).toBeVisible();
    await sendMessage({ page: userPage, content: userMsg });

    await expect(adminPage.getByText(userMsg)).toBeVisible();
  });

  test("empty message cannot be sent", async ({ adminPage }) => {
    await navigateToPerson({ page: adminPage, personName: "Fabia" });

    const sendButton = adminPage.getByTestId("sendMessageButton");
    await expect(sendButton).toBeDisabled();
  });
});
