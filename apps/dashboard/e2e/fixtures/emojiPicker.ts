import { expect, type Page } from "@playwright/test";

const EMOJI_SEARCH_TERMS = {
  "😂": "tears of joy",
  "👍": "thumbs up",
  "🎉": "party popper",
  "❤️": "red heart",
} as const;

const getEmojiSearchTerm = (emoji: string) =>
  EMOJI_SEARCH_TERMS[emoji as keyof typeof EMOJI_SEARCH_TERMS] ?? emoji;

export const locateEmojiPicker = (page: Page) =>
  page.locator("svelte=EmojiPicker").filter({ hasText: "Smileys & People" }).first();

export const clickEmojiPickerButton = async (page: Page, emoji: string) => {
  const picker = locateEmojiPicker(page);
  await expect(picker).toBeVisible();

  await picker.getByPlaceholder("Search for an emoji...").fill(getEmojiSearchTerm(emoji));

  const emojiButton = picker.getByRole("button", { name: emoji, exact: true }).first();
  await expect(emojiButton).toBeVisible();
  await emojiButton.click();
};

export const clickCustomEmojiPickerButton = async (page: Page, name: string) => {
  const picker = locateEmojiPicker(page);
  await expect(picker).toBeVisible();

  await picker.getByPlaceholder("Search for an emoji...").fill(name);

  const emojiButton = picker.getByRole("button", { name: `:${name}:`, exact: true }).first();
  await expect(emojiButton).toBeVisible();
  await emojiButton.click();
};
