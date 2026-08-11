import { expect, type Page } from "@playwright/test";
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

  await page.getByTestId("messageGroup").getByText(messageContent).hover();
  await page.getByRole("button", { name: "Add reaction" }).click();
  await clickEmojiPickerButton(page, emoji);

  const reactionBadge = page.getByRole("button", { name: new RegExp(`${emoji} reaction`) });
  await expect(reactionBadge).toBeVisible();

  return {
    deleteReaction: async () => {
      const badge = page.getByRole("button", { name: new RegExp(`${emoji} reaction`) });
      await badge.click();
      await expect(badge).not.toBeVisible();
    },
  };
};
