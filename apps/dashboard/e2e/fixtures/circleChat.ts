import { expect, type Locator, type Page } from "@playwright/test";
import {
  type CircleChatOff,
  markContextOff,
  switchOffCircleChat,
} from "$e2e/fixtures/circleChatSwitch";
import {
  type CircleChatView,
  circleChatShell,
  conversationPane,
  waitForAppStartup,
} from "$e2e/fixtures/circleSurface";
import { createCircle, type TestCircle } from "$e2e/fixtures/db";
import { fillEditor } from "$e2e/fixtures/tiptap";
import { isolatedTest, seededTest } from "$e2e/fixtures/users";
import { createWorkspaceActors } from "$e2e/fixtures/workspaceActors";

const SURFACE_TIMEOUT_MS = 30_000;
const MENU_ATTEMPT_TIMEOUT_MS = 2000;
const MENU_OPEN_TIMEOUT_MS = 15_000;

const VIEW_SEGMENTS: Record<CircleChatView, string> = {
  chat: "",
  conversations: "/conversations",
  board: "/board",
  table: "/table",
  files: "/files",
};

type DeferredCleanup = () => Promise<void>;

interface CircleChatFixtures {
  chatCircle: TestCircle;
  cleanupAfterPages: DeferredCleanup[];
}

export const circleChatTest = isolatedTest.extend<CircleChatFixtures>({
  cleanupAfterPages: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture with no dependencies
    async ({}, use) => {
      const cleanups: DeferredCleanup[] = [];

      await use(cleanups);
      for (const cleanup of [...cleanups].reverse()) await cleanup();
    },
    { auto: true },
  ],
  chatCircle: async ({ cleanupAfterPages, workspaceActors }, use) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    cleanupAfterPages.push(circle.deleteCircle);
    await use(circle);
  },
});

export const circleChatWorkerTest = circleChatTest.extend({
  workspaceActors: [
    async ({ playwright }, use, workerInfo) => {
      const { actors, cleanup } = await createWorkspaceActors({
        apiRequest: playwright.request,
        circleChat: "workerOn",
        workerIndex: workerInfo.workerIndex,
      });
      await use(actors);
      await cleanup();
    },
    { scope: "worker" },
  ],
});

interface CircleChatOffWorkerFixtures {
  circleChatOff: CircleChatOff;
}

export const circleChatOffTest = isolatedTest.extend<
  Record<never, never>,
  CircleChatOffWorkerFixtures
>({
  workspaceActors: [
    async ({ playwright }, use, workerInfo) => {
      const { actors, cleanup } = await createWorkspaceActors({
        apiRequest: playwright.request,
        circleChat: "off",
        workerIndex: workerInfo.workerIndex,
      });
      await use(actors);
      await cleanup();
    },
    { scope: "worker" },
  ],
  circleChatOff: [
    async ({ workspaceActors }, use) => {
      await use(await switchOffCircleChat(workspaceActors.workspace.id));
    },
    { scope: "worker" },
  ],
  adminContext: async ({ adminContext, circleChatOff }, use) => {
    await circleChatOff.prepareContext(adminContext);
    await use(adminContext);
  },
  userContext: async ({ userContext, circleChatOff }, use) => {
    await circleChatOff.prepareContext(userContext);
    await use(userContext);
  },
  testUserContext: async ({ testUserContext, circleChatOff }, use) => {
    await circleChatOff.prepareContext(testUserContext);
    await use(testUserContext);
  },
});

export const seededCircleChatOffTest = seededTest.extend({
  adminContext: async ({ adminContext }, use) => {
    await markContextOff(adminContext);
    await use(adminContext);
  },
  userContext: async ({ userContext }, use) => {
    await markContextOff(userContext);
    await use(userContext);
  },
});

export const circleChatViewUrl = (circle: Pick<TestCircle, "url">, view: CircleChatView) =>
  `${circle.url}${VIEW_SEGMENTS[view]}`;

interface OpenCircleChatOptions {
  page: Page;
  circle: Pick<TestCircle, "url">;
  view?: CircleChatView;
}

export const openCircleChat = async ({ page, circle, view = "chat" }: OpenCircleChatOptions) => {
  const url = circleChatViewUrl(circle, view);

  await page.goto(url, { waitUntil: "load" });
  await expect(page).toHaveURL(url);
  await expect(circleChatShell(page, view)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);
};

interface PaneConversation {
  id: string;
  title: string;
  url: string;
}

export const paneOf = (page: Page, conversation: Pick<PaneConversation, "id" | "title">) =>
  page
    .getByRole("region", { name: conversation.title })
    .and(conversationPane(page, conversation.id));

interface OpenConversationPaneOptions {
  page: Page;
  conversation: PaneConversation;
}

export const openConversationPane = async ({ page, conversation }: OpenConversationPaneOptions) => {
  const pane = paneOf(page, conversation);

  await page.goto(conversation.url, { waitUntil: "load" });
  await expect(pane).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await waitForAppStartup(page);

  return pane;
};

export const chatView = (page: Page) => page.locator('[data-circle-chat-view="chat"]');

export const chatComposer = (page: Page) => chatView(page).locator("[data-chat-composer]");

export const paneComposer = (pane: Locator) => pane.locator("[data-chat-composer]");

export const composerTextbox = (composer: Locator) => composer.getByRole("textbox");

export const composerSendButton = (composer: Locator) => composer.getByTestId("sendMessageButton");

export const composerFileInput = (composer: Locator) => composer.locator('input[type="file"]');

export const composerAttachments = (composer: Locator) =>
  composer.getByRole("list", { name: "Attachments", exact: true }).getByRole("listitem");

export const composerReplyChip = (composer: Locator) => composer.locator("[data-composer-reply]");

interface SendChatMessageOptions {
  composer: Locator;
  text: string;
}

export const sendChatMessage = async ({ composer, text }: SendChatMessageOptions) => {
  const send = composerSendButton(composer);

  await expect(composerTextbox(composer)).toBeVisible({ timeout: SURFACE_TIMEOUT_MS });
  await fillEditor({ locator: composer, text });
  await expect(send).toBeEnabled();
  await send.click();
};

export const chatStream = (page: Page) => page.getByTestId("circle-chat-scroll");

const STREAM_MESSAGE = "[data-chat-message]:not([data-proactive-annotation])";

export const streamMessage = (page: Page, text: string) =>
  chatStream(page).locator(STREAM_MESSAGE).filter({ hasText: text });

export const streamMessageById = (page: Page, messageId: string) =>
  chatStream(page).locator(`[data-chat-message="${messageId}"]`);

interface StreamMessageInOptions {
  page: Page;
  conversationId: string;
  text: string;
}

export const streamMessageIn = ({ page, conversationId, text }: StreamMessageInOptions) =>
  chatStream(page)
    .locator(`[data-chat-conversation="${conversationId}"] ${STREAM_MESSAGE}`)
    .filter({ hasText: text });

export const streamConversationAnchor = (page: Page, conversationId: string) =>
  chatStream(page).locator(`[data-chat-anchor="${conversationId}"]`);

export const streamUnreadDivider = (page: Page) =>
  chatStream(page).locator("[data-chat-unread-divider]");

export const streamTypingStatus = (page: Page) =>
  page.locator("[data-chat-typing-slot]").locator('[aria-live="polite"]');

export const messageReplyJump = (message: Locator, repliedToMessageId: string) =>
  message.locator(`[data-chat-reply-jump="${repliedToMessageId}"]`);

export const messageEditedMarker = (message: Locator) => message.locator("[data-chat-edited]");

export const messageAttachments = (message: Locator) => message.locator("[data-chat-tray]");

export const messageToolbar = (message: Locator) => message.locator("[data-chat-actions]");

export const messageMoreOptions = (message: Locator) =>
  messageToolbar(message).getByTestId("chatMessageMoreOptions");

export const paneMessage = (pane: Locator, text: string) =>
  pane.locator("[data-circle-pane-message]").filter({ hasText: text });

export const paneMessageById = (pane: Locator, messageId: string) =>
  pane.locator(`[data-circle-pane-message="${messageId}"]`);

export const paneStatusChip = (pane: Locator) =>
  pane.getByRole("button").and(pane.locator("[data-status-chip]"));

export const paneMenuButton = (pane: Locator) =>
  pane.getByRole("button").and(pane.locator("[data-conversation-menu]"));

export const paneTitleInput = (pane: Locator) => pane.locator("[data-conversation-title-input]");

export const agreedNudge = (page: Page, conversationId: string) =>
  page.locator(`[data-agreed-nudge="${conversationId}"]`);

export const conversationPicker = (page: Page) => page.locator("[data-conversation-picker]");

export const chatMessageId = async (message: Locator) => {
  const id = await message.getAttribute("data-chat-message");

  if (id === null) throw new Error("Chat message row has no message id");

  return id;
};

interface ClickMessageToolbarButtonOptions {
  message: Locator;
  name: string;
}

export const clickMessageToolbarButton = async ({
  message,
  name,
}: ClickMessageToolbarButtonOptions) => {
  await expect(async () => {
    await message.hover();
    await messageToolbar(message)
      .getByRole("button", { name, exact: true })
      .click({ timeout: MENU_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: MENU_OPEN_TIMEOUT_MS });
};

interface OpenChatMessageMenuOptions {
  page: Page;
  message: Locator;
  text: string;
}

export const openChatMessageMenu = async ({ page, message, text }: OpenChatMessageMenuOptions) => {
  const menu = page.getByRole("menu");

  await expect(async () => {
    await message.getByText(text, { exact: true }).click({ button: "right" });
    await expect(menu).toBeVisible({ timeout: MENU_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: MENU_OPEN_TIMEOUT_MS });

  return menu;
};

interface OpenMenuFromOptions {
  page: Page;
  trigger: Locator;
}

export const openMenuFrom = async ({ page, trigger }: OpenMenuFromOptions) => {
  const menu = page.getByRole("menu");

  await expect(async () => {
    if (!(await menu.isVisible())) await trigger.click({ timeout: MENU_ATTEMPT_TIMEOUT_MS });

    await expect(menu).toBeVisible({ timeout: MENU_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: MENU_OPEN_TIMEOUT_MS });

  return menu;
};

interface ChooseMenuItemOptions {
  page: Page;
  name: string | RegExp;
}

export const chooseMenuItem = async ({ page, name }: ChooseMenuItemOptions) => {
  const menu = page.getByRole("menu");

  await menu.last().getByRole("menuitem", { name, exact: true }).click();
  await expect(menu).toHaveCount(0);
};

export const cancelComposerReply = async (composer: Locator) => {
  const chip = composerReplyChip(composer);

  await chip.getByRole("button").click();
  await expect(chip).toHaveCount(0);
};

export const cancelMessageEdit = async (message: Locator) => {
  const cancel = message.getByRole("button", { name: "Esc to cancel", exact: true });

  await cancel.click();
  await expect(cancel).toHaveCount(0);
};
