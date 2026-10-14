import { expect } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  chatMessageId,
  conversationPicker,
  openChatMessageMenu,
  openConversationPane,
  paneComposer,
  paneMessage,
  sendChatMessage,
  streamMessageIn,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { createChatConversation, getChatMessage } from "$e2e/fixtures/circleChatSeed";

test.describe("Circle chat corrections", () => {
  test("moving a filed message to another conversation refiles and retags it", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const target = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    const source = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const text = `Pricing copy goes out with the launch ${shortId()}`;
    const targetTag = `[data-switch-tag="${target.id}"]`;

    const pane = await openConversationPane({ page: adminPage, conversation: source });
    await sendChatMessage({ composer: paneComposer(pane), text });

    const filed = streamMessageIn({ page: adminPage, conversationId: source.id, text });
    await expect(filed).toBeVisible();
    await expect(filed.locator(targetTag)).toHaveCount(0);
    const messageId = await chatMessageId(filed);

    const menu = await openChatMessageMenu({ page: adminPage, message: filed, text });
    await menu.getByRole("menuitem", { name: "Move to…", exact: true }).click();
    const picker = conversationPicker(adminPage);
    await expect(picker).toBeVisible();
    await picker.getByRole("option", { name: target.title }).click();
    await expect(adminPage.getByRole("menu")).toHaveCount(0);

    await expect(adminPage.getByText(`Moved to ${target.title}`, { exact: true })).toBeVisible();

    const moved = streamMessageIn({ page: adminPage, conversationId: target.id, text });
    await expect(moved).toBeVisible();
    await expect(moved.locator(targetTag)).toBeVisible();
    await expect(paneMessage(pane, text)).toHaveCount(0);

    await awaitServerMutations(adminPage);
    expect(await getChatMessage(messageId)).toMatchObject({
      postId: target.id,
      filing: "corrected",
    });
  });
});
