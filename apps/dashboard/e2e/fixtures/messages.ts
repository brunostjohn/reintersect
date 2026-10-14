import { expect, type Locator, type Page } from "@playwright/test";
import { clickEmojiPickerButton } from "./emojiPicker";
import { fillEditor } from "./tiptap";

interface SendMessageOptions {
  page: Page;
  content: string;
}

export const sendMessage = async ({ page, content }: SendMessageOptions) => {
  await fillEditor({ locator: page.locator("body"), text: content });

  const sendButton = page.getByTestId("sendMessageButton");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  await expect(page.getByText(content)).toBeVisible({ timeout: 15_000 });

  return { content };
};

interface NavigateToConversationOptions {
  page: Page;
}
interface ConversationOptions {
  memberId: string;
}

export const conversationWith = ({ memberId }: ConversationOptions) => ({
  navigateTo: async ({ page }: NavigateToConversationOptions) => {
    await page.goto(`/people/${memberId}`, { waitUntil: "load" });
    await expect(page).toHaveURL(`/people/${memberId}`);
    await expect(page.getByTestId("sendMessageButton")).toBeVisible({ timeout: 15_000 });
  },
});

export const waitForPeopleSidebar = async (page: Page) => {
  await expect(page.getByTestId("peopleSidebar")).toBeVisible({ timeout: 15_000 });
};

export const dmThread = (page: Page) => page.getByTestId("dm-message-scroll");

export const dmComposer = (page: Page) => page.getByTestId("chatComposerSurface");

export const dmMessage = (page: Page, text: string) =>
  dmThread(page).locator("[data-chat-message]").filter({ hasText: text });

export const dmMessageById = (page: Page, id: string) =>
  dmThread(page).locator(`[data-chat-message="${id}"]`);

export const dmMessageId = async (message: Locator) => {
  const id = await message.getAttribute("data-chat-message");

  if (id === null) throw new Error("DM message row has no message id");

  return id;
};

export const dmEditCancel = (page: Page) => page.getByRole("button", { name: "Esc to cancel" });

export type DmMessageAction = "Edit" | "Delete";

interface ChooseDmMessageActionOptions {
  page: Page;
  text: string;
  action: DmMessageAction;
}

export const chooseDmMessageAction = async ({
  page,
  text,
  action,
}: ChooseDmMessageActionOptions) => {
  const menu = page.getByRole("menu");
  const message = dmMessage(page, text);

  await expect(async () => {
    await message.getByText(text, { exact: true }).click({ button: "right" });
    await expect(menu).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  await menu.getByRole("menuitem", { name: action, exact: true }).click();
  await expect(menu).toBeHidden();
};

const DEFAULT_EMOJI = "😂";

interface MakeMessageReactionOptions {
  page: Page;
  messageContent: string;
  emoji?: string;
}

export const makeMessageReaction = async ({
  page,
  messageContent,
  emoji = DEFAULT_EMOJI,
}: MakeMessageReactionOptions) => {
  await expect(page).toHaveURL(/\/people\/.+/);

  const message = dmMessage(page, messageContent);
  await message.getByText(messageContent, { exact: true }).hover();
  await message.getByRole("button", { name: "Add reaction", exact: true }).click();
  await clickEmojiPickerButton(page, emoji);

  const reactionBadge = message.getByRole("button", { name: new RegExp(`${emoji} reaction`) });
  await expect(reactionBadge).toBeVisible();

  return {
    deleteReaction: async () => {
      const badge = message.getByRole("button", { name: new RegExp(`${emoji} reaction`) });
      await badge.click();
      await expect(badge).not.toBeVisible();
    },
  };
};
