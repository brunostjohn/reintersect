import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  circleChatTest as base,
  chatComposer,
  composerSendButton,
  composerTextbox,
  openCircleChat,
  openConversationPane,
  paneMessage,
  streamMessage,
} from "$e2e/fixtures/circleChat";
import { livePaneTextbox } from "$e2e/fixtures/circleChatPaneViews";
import { createChatConversation } from "$e2e/fixtures/circleChatSeed";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { fillEditor } from "$e2e/fixtures/tiptap";

const SYNC_TIMEOUT = { timeout: 30_000 };

const test = base.extend<{ otherDevicePage: Page }>({
  otherDevicePage: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    await use(page);
    await settlePendingServerMutations(page);
    await context.close();
  },
});

const livePaneComposer = (pane: Locator) =>
  pane.locator("[data-chat-composer]:not([data-composer-placeholder])");

test.describe("Circle chat composer drafts across devices", () => {
  test("a chat draft shows up on another device and clears there once it's sent", async ({
    adminPage,
    otherDevicePage,
    chatCircle,
  }) => {
    const draft = `Pricing review moves to Thursday ${shortId()}`;
    const composer = chatComposer(adminPage);
    const otherTextbox = composerTextbox(chatComposer(otherDevicePage));

    await openCircleChat({ page: adminPage, circle: chatCircle });
    await fillEditor({ locator: composer, text: draft });

    await openCircleChat({ page: otherDevicePage, circle: chatCircle });
    await expect(otherTextbox).toContainText(draft, SYNC_TIMEOUT);

    await composerSendButton(composer).click();

    await expect(streamMessage(adminPage, draft)).toBeVisible();
    await expect(composerTextbox(composer)).toHaveText("");
    await expect(otherTextbox).toHaveText("", SYNC_TIMEOUT);
  });

  test("a conversation pane draft shows up on another device and clears there once it's sent", async ({
    adminPage,
    otherDevicePage,
    chatCircle,
    workspaceActors,
  }) => {
    const conversation = await createChatConversation({
      authorMemberId: workspaceActors.admin.memberId,
      circle: chatCircle,
      title: `Launch checklist ${shortId()}`,
    });
    const draft = `Release notes are on me ${shortId()}`;

    const pane = await openConversationPane({ page: adminPage, conversation });
    const composer = livePaneComposer(pane);

    await expect(livePaneTextbox(pane)).toBeEditable(SYNC_TIMEOUT);
    await fillEditor({ locator: composer, text: draft });

    const otherPane = await openConversationPane({ page: otherDevicePage, conversation });
    const otherTextbox = livePaneTextbox(otherPane);

    await expect(otherTextbox).toContainText(draft, SYNC_TIMEOUT);

    await composerSendButton(composer).click();

    await expect(paneMessage(pane, draft)).toBeVisible(SYNC_TIMEOUT);
    await expect(otherTextbox).toHaveText("", SYNC_TIMEOUT);
  });
});
