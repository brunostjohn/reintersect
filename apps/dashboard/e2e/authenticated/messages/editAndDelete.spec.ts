import { expect } from "@playwright/test";
import {
  chooseDmMessageAction,
  conversationWith,
  dmComposer,
  dmEditCancel,
  dmMessage,
  dmMessageById,
  dmMessageId,
  isolatedTest,
  makeMessageReaction,
  sendMessage,
  shortId,
} from "$e2e/fixtures";

const test = isolatedTest;

test.describe("Editing messages", () => {
  test("user can edit their own message", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const original = `Original msg ${shortId()}`;
    await sendMessage({ page: testUserPage, content: original });

    const id = await dmMessageId(dmMessage(testUserPage, original));
    await chooseDmMessageAction({ page: testUserPage, text: original, action: "Edit" });
    await expect(dmEditCancel(testUserPage)).toBeVisible();

    const editor = dmMessageById(testUserPage, id).getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.click();
    await expect(editor).toBeFocused();
    await editor.press("ControlOrMeta+a");
    const edited = `Edited msg ${shortId()}`;
    await editor.press("Backspace");
    await editor.pressSequentially(edited);
    await expect(editor).toContainText(edited);
    await editor.press("Enter");

    await expect(dmMessageById(testUserPage, id).getByText(edited)).toBeVisible();
    await expect(dmMessageById(testUserPage, id).getByText("(edited)")).toBeVisible();
  });

  test("pressing Escape cancels editing", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Cancel edit ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    const id = await dmMessageId(dmMessage(testUserPage, content));
    await chooseDmMessageAction({ page: testUserPage, text: content, action: "Edit" });
    await expect(dmEditCancel(testUserPage)).toBeVisible();

    const editor = dmMessageById(testUserPage, id).getByRole("textbox");
    await expect(editor).toBeVisible();
    await editor.click();
    await expect(editor).toBeFocused();
    await editor.press("Escape");

    await expect(dmEditCancel(testUserPage)).not.toBeVisible();
    await expect(editor).not.toBeVisible();
    await expect(dmMessage(testUserPage, content)).toBeVisible();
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

    const composer = dmComposer(testUserPage).getByRole("textbox");
    await composer.click();
    await testUserPage.keyboard.press("ArrowUp");

    await expect(dmEditCancel(testUserPage)).toBeVisible();
    await expect(dmMessage(testUserPage, content).getByRole("textbox")).toBeVisible();
    await testUserPage.keyboard.press("Escape");
    await expect(dmEditCancel(testUserPage)).not.toBeVisible();
  });
});

test.describe("Deleting messages", () => {
  test("user can delete their own message", async ({ testUserPage, workspaceActors }) => {
    await conversationWith({ memberId: workspaceActors.user.memberId }).navigateTo({
      page: testUserPage,
    });

    const content = `Delete me ${shortId()}`;
    await sendMessage({ page: testUserPage, content });

    await chooseDmMessageAction({ page: testUserPage, text: content, action: "Delete" });

    const dialog = testUserPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(dialog).not.toBeVisible();
    await expect(dmMessage(testUserPage, content)).toHaveCount(0);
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

    await chooseDmMessageAction({ page: testUserPage, text: content, action: "Delete" });

    const dialog = testUserPage.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

    await expect(dialog).not.toBeVisible();
    await expect(dmMessage(testUserPage, content)).toBeVisible();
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
    const adminMessage = dmMessage(adminPage, content);
    await expect(adminMessage).toBeVisible();

    await chooseDmMessageAction({ page: testUserPage, text: content, action: "Delete" });
    await testUserPage
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    await expect(dmMessage(testUserPage, content)).toHaveCount(0);
    await expect(adminMessage).toHaveCount(0);
  });
});

test.describe("Message reactions", () => {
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

    const message = dmMessage(testUserPage, content);
    await expect(message.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
    await expect(message.getByRole("button", { name: /👍 reaction/ })).toBeVisible();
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
    const adminMessage = dmMessage(adminPage, content);
    await expect(adminMessage).toBeVisible();

    const adminBadge = adminMessage.getByRole("button", { name: /😂 reaction/ });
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
    const adminMessage = dmMessage(adminPage, content);
    await expect(adminMessage).toBeVisible();
    await makeMessageReaction({ page: adminPage, messageContent: content, emoji: "👍" });

    await expect(adminMessage.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
    await expect(adminMessage.getByRole("button", { name: /👍 reaction/ })).toBeVisible();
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
    const adminMessage = dmMessage(adminPage, content);
    await expect(adminMessage).toBeVisible();
    await expect(adminMessage.getByRole("button", { name: /😂 reaction/ })).toBeVisible();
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

    const badge = dmMessage(testUserPage, content).getByRole("button", { name: /😂 reaction/ });
    const reactorName = testUserPage.getByTestId("reactionTooltip").getByText(testUser.firstName);
    await expect(async () => {
      await testUserPage.mouse.move(0, 0);
      await badge.hover();
      await expect(reactorName).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });
  });
});
