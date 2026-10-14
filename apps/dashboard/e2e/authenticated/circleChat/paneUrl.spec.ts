import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId, type TestCircle } from "$e2e/fixtures";
import {
  circleChatViewUrl,
  openCircleChat,
  paneMessageById,
  paneOf,
  streamMessageById,
  circleChatTest as test,
} from "$e2e/fixtures/circleChat";
import { createChatMessages } from "$e2e/fixtures/circleChatMessageSeed";
import {
  blurActiveElement,
  livePaneTextbox,
  paneCloseButton,
  viewUrl,
} from "$e2e/fixtures/circleChatPaneViews";
import { type ChatConversation, createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { conversationRow, conversationsView } from "$e2e/fixtures/circleChatViews";
import { circleChatShell } from "$e2e/fixtures/circleSurface";

const MOUNTED_MARK = "data-e2e-mounted";

interface OpenFromListOptions {
  page: Page;
  circle: TestCircle;
  conversation: ChatConversation;
}

const openFromConversations = async ({ page, circle, conversation }: OpenFromListOptions) => {
  const path = circleChatViewUrl(circle, "conversations");
  const pane = paneOf(page, conversation);

  await conversationRow(page, conversation.id)
    .getByRole("link", { name: conversation.title })
    .click();
  await expect(page).toHaveURL(viewUrl({ path, pane: conversation.id }));
  await expect(pane).toBeVisible();

  return pane;
};

test.describe("Circle chat pane in the URL", () => {
  test.beforeEach(async ({ adminPage }) => {
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
  });

  test("opening a conversation from Conversations adds it to the URL over the same list, and closing removes it", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const path = circleChatViewUrl(chatCircle, "conversations");
    const rowLink = conversationRow(adminPage, conversation.id).getByRole("link", {
      name: conversation.title,
    });

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    await expect(rowLink).toBeVisible();
    await conversationsView(adminPage).evaluate(
      (list, mark) => list.setAttribute(mark, ""),
      MOUNTED_MARK,
    );

    const pane = await openFromConversations({ page: adminPage, circle: chatCircle, conversation });

    await expect(circleChatShell(adminPage, "conversations")).toBeVisible();
    await expect(conversationsView(adminPage)).toHaveAttribute(MOUNTED_MARK, "");
    await expect(rowLink).toHaveAttribute("aria-current", "true");

    await paneCloseButton(pane).click();

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(pane).toHaveCount(0);
    await expect(conversationsView(adminPage)).toHaveAttribute(MOUNTED_MARK, "");
    await expect(rowLink).not.toHaveAttribute("aria-current", "true");
  });

  test("Back closes a pane that a view opened", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Pricing page ${shortId()}`,
    });
    const path = circleChatViewUrl(chatCircle, "conversations");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    const pane = await openFromConversations({ page: adminPage, circle: chatCircle, conversation });

    await adminPage.goBack();

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(pane).toHaveCount(0);
    await expect(conversationRow(adminPage, conversation.id)).toBeVisible();
  });

  test("Esc closes the pane, but not while you're typing in its composer", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Offsite plan ${shortId()}`,
    });
    const path = circleChatViewUrl(chatCircle, "conversations");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    const pane = await openFromConversations({ page: adminPage, circle: chatCircle, conversation });
    const textbox = livePaneTextbox(pane);

    await expect(textbox).toBeEditable({ timeout: 30_000 });
    await textbox.click();
    await expect(textbox).toBeFocused();
    await adminPage.keyboard.press("Escape");

    await expect(textbox).toBeFocused();
    await expect(pane).toBeVisible();
    await expect(adminPage).toHaveURL(viewUrl({ path, pane: conversation.id }));

    await blurActiveElement(adminPage);
    await adminPage.keyboard.press("Escape");

    await expect(adminPage).toHaveURL(viewUrl({ path }));
    await expect(pane).toHaveCount(0);
  });

  test("Show in chat on a pane message opens the chat on that message with the pane still open", async ({
    adminPage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Release notes ${shortId()}`,
    });
    const [message] = await createChatMessages({
      circle: chatCircle,
      messages: [
        {
          authorMemberId: workspaceActors.admin.memberId,
          conversation,
          text: `Release notes go out with the build ${shortId()}`,
        },
      ],
    });

    if (message === undefined) throw new Error("Expected the seeded pane message");

    await openCircleChat({ page: adminPage, circle: chatCircle, view: "conversations" });
    const pane = await openFromConversations({ page: adminPage, circle: chatCircle, conversation });
    const paneRow = paneMessageById(pane, message.id);

    await expect(paneRow).toContainText(message.text);
    await paneRow.getByRole("link", { name: /Show in chat$/ }).click();

    await expect(adminPage).toHaveURL(
      (url) => url.pathname === chatCircle.url && url.hash === `#chat-${message.id}`,
    );
    await expect(circleChatShell(adminPage, "chat")).toBeVisible();
    await expect(streamMessageById(adminPage, message.id)).toContainText(message.text);
    await expect(pane).toBeVisible();
  });
});
