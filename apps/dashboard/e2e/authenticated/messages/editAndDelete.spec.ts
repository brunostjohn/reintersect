import { expect } from "@playwright/test";
import {
  conversationWith,
  isolatedTest,
  makeMessageReaction,
  sendMessage,
  shortId,
} from "$e2e/fixtures";

const test = isolatedTest;

const editHint = "Escape to Cancel";

test.describe("Editing messages", () => {
  test("user can edit their own message", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const original = `Original msg ${shortId()}`;
    await sendMessage({ page: testUserPage, content: original });

    await testUserPage.getByText(original).hover();
    await testUserPage.getByRole("button", { name: "Edit message" }).click();
    await expect(testUserPage.getByText(editHint)).toBeVisible();

    const editor = testUserPage.locator("svelte=EditMessageEditor").getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.click();
    await expect(editor).toBeFocused();
    await editor.press("ControlOrMeta+a");
    const edited = `Edited msg ${shortId()}`;
    await editor.press("Backspace");
    await editor.pressSequentially(edited);
    await expect(editor).toContainText(edited);
    await editor.press("Enter");

    await expect(testUserPage.getByText(edited)).toBeVisible();
    await expect(testUserPage.getByText("(edited)")).toBeVisible();
  });

  test("pressing Escape cancels editing", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Cancel edit ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await testUserPage.getByText(content).hover();
    await testUserPage.getByRole("button", { name: "Edit message" }).click();
    await expect(testUserPage.getByText(editHint)).toBeVisible();

    const editor = testUserPage.locator("svelte=EditMessageEditor").getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.click();
    await expect(editor).toBeFocused();
    await editor.press("Escape");

    await expect(testUserPage.getByText(editHint)).not.toBeVisible();
    await expect(testUserPage.getByText(content)).toBeVisible();
  });

  test("ArrowUp in empty editor opens edit for last own message", async ({
    testUserPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `ArrowUp edit ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    const composer = testUserPage.locator("body").locator("[contenteditable]").first();
    await composer.click();
    await testUserPage.keyboard.press("ArrowUp");

    await expect(testUserPage.getByText(editHint)).toBeVisible();
    await testUserPage.keyboard.press("Escape");
  });
});

test.describe("Deleting messages", () => {
  test("user can delete their own message", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Delete me ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await testUserPage.getByText(content).hover();
    await testUserPage.getByRole("button", { name: "Delete message" }).click();

    const dialog = testUserPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete" }).click();

    await expect(testUserPage.getByText(content)).not.toBeVisible();
  });

  test("cancel button in delete dialog does not delete", async ({
    testUserPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Keep me ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await testUserPage.getByText(content).hover();
    await testUserPage.getByRole("button", { name: "Delete message" }).click();

    const dialog = testUserPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await expect(dialog).not.toBeVisible();
    await expect(testUserPage.getByText(content)).toBeVisible();
  });

  test("deleted message disappears for the other user too", async ({
    testUserPage,
    testUser,
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Cross delete ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await conversationWith({ memberId: testUser.memberId }).navigateTo({ page: adminPage });
    const adminMessage = adminPage.getByTestId("messageGroup").getByText(content);
    await expect(adminMessage).toBeVisible();

    await testUserPage.getByText(content).hover();
    await testUserPage.getByRole("button", { name: "Delete message" }).click();
    await testUserPage.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

    await expect(testUserPage.getByText(content)).not.toBeVisible();
    await expect(adminMessage).not.toBeVisible();
  });
});

test.describe("Message reactions", () => {
  test("user can react to their own message", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React own ${shortId()}`;
    await sendMessage({ page: testUserPage, content });
    await makeMessageReaction({ page: testUserPage, messageContent: content });
  });

  test("user can remove a reaction", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React remove ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    const { deleteReaction } = await makeMessageReaction({
      page: testUserPage,
      messageContent: content,
    });
    await deleteReaction();
  });

  test("user can remove a reaction and re-react", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React toggle ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    const { deleteReaction } = await makeMessageReaction({
      page: testUserPage,
      messageContent: content,
    });
    await deleteReaction();
    await makeMessageReaction({ page: testUserPage, messageContent: content });
  });

  test("user can react with multiple different emojis", async ({
    testUserPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React multi ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await makeMessageReaction({ page: testUserPage, messageContent: content, emoji: "😂" });
    await makeMessageReaction({ page: testUserPage, messageContent: content, emoji: "👍" });

    await expect(testUserPage.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
    await expect(testUserPage.getByRole("button", { name: /👍 reaction/ })).toBeVisible();
  });

  test("two users can react with the same emoji", async ({
    testUserPage,
    testUser,
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React same ${shortId()}`;
    await sendMessage({ page: testUserPage, content });
    await makeMessageReaction({ page: testUserPage, messageContent: content });

    await conversationWith({ memberId: testUser.memberId }).navigateTo({ page: adminPage });
    await expect(adminPage.getByTestId("messageGroup").getByText(content)).toBeVisible();

    const adminBadge = adminPage.getByRole("button", { name: /😂 reaction/ });
    await expect(adminBadge).toContainText("1");
    await adminBadge.click();
    await expect(adminBadge).toContainText("2");
  });

  test("two users can react with different emojis", async ({
    testUserPage,
    testUser,
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React diff ${shortId()}`;
    await sendMessage({ page: testUserPage, content });
    await makeMessageReaction({ page: testUserPage, messageContent: content, emoji: "😂" });

    await conversationWith({ memberId: testUser.memberId }).navigateTo({ page: adminPage });
    await expect(adminPage.getByTestId("messageGroup").getByText(content)).toBeVisible();
    await makeMessageReaction({ page: adminPage, messageContent: content, emoji: "👍" });

    await expect(adminPage.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
    await expect(adminPage.getByRole("button", { name: /👍 reaction/ })).toBeVisible();
  });

  test("reaction is visible to the other user", async ({
    testUserPage,
    testUser,
    adminPage,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.admin.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React visible ${shortId()}`;
    await sendMessage({ page: testUserPage, content });
    await makeMessageReaction({ page: testUserPage, messageContent: content });

    await conversationWith({ memberId: testUser.memberId }).navigateTo({ page: adminPage });
    await expect(adminPage.getByTestId("messageGroup").getByText(content)).toBeVisible();
    await expect(adminPage.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
  });

  test("hovering a reaction shows tooltip with reactor name", async ({
    testUserPage,
    testUser,
    workspaceActors,
  }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `React tooltip ${shortId()}`;
    await sendMessage({ page: testUserPage, content });
    await makeMessageReaction({ page: testUserPage, messageContent: content });

    const badge = testUserPage.getByRole("button", { name: /😂 reaction/ });
    const reactorName = testUserPage.getByTestId("reactionTooltip").getByText(testUser.firstName);
    await expect(async () => {
      await testUserPage.mouse.move(0, 0);
      await badge.hover();
      await expect(reactorName).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });
  });
});
