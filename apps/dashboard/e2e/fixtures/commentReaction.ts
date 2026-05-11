import { expect, type Page } from "@playwright/test";

const DEFAULT_EMOJI = "😂";

const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

interface MakeCommentReactionOptions {
  page: Page;
  commentContent: string;
  emoji?: string;
}

export const makeCommentReaction = async ({
  page,
  commentContent,
  emoji = DEFAULT_EMOJI,
}: MakeCommentReactionOptions) => {
  await expect(page).toHaveURL(/\/circles\/[^/]+\/conversation\/[^/]+/);

  const replyElement = locateReply(page, commentContent);
  await expect(replyElement).toBeVisible();

  await replyElement.hover();

  const addReactionButton = replyElement.locator(".lucide-smile-plus").first();
  await expect(addReactionButton).toBeVisible();
  await addReactionButton.click();

  await expect(
    page
      .locator("svelte=EmojiPicker")
      .filter({ hasText: "Smileys & People" })
      .locator("div .w-fit"),
  ).toBeVisible();
  await expect(page.locator("#people")).toBeVisible();

  await page.locator("svelte=EmojiCategory").getByRole("button", { name: emoji }).click();

  const reactionBadge = replyElement.getByRole("button", { name: new RegExp(emoji) });
  await expect(reactionBadge).toBeVisible();

  return {
    deleteReaction: async () => {
      const badge = locateReply(page, commentContent).getByRole("button", {
        name: new RegExp(emoji),
      });
      await badge.click();
      await expect(badge).not.toBeVisible();
    },
  };
};
