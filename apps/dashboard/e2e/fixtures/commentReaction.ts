import { expect, type Page } from "@playwright/test";
import { clickEmojiPickerButton } from "./emojiPicker";
import { awaitServerMutations } from "./serverMutations";

const DEFAULT_EMOJI = "😂";

const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

const locateAddReactionButton = (page: Page, text: string) =>
  locateReply(page, text).locator("button:has(.lucide-smile-plus)").first();

const hoverReply = async (page: Page, text: string) => {
  await expect(async () => {
    const replyElement = locateReply(page, text);
    await expect(replyElement).toBeVisible();

    const box = await replyElement.boundingBox();

    if (!box) {
      throw new Error("Reply element is not available for hover");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 24));
    await expect(locateAddReactionButton(page, text)).toBeVisible();
  }).toPass();
};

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

  await hoverReply(page, commentContent);

  const addReactionButton = locateAddReactionButton(page, commentContent);
  await expect(addReactionButton).toBeVisible();
  await addReactionButton.click();

  await clickEmojiPickerButton(page, emoji);

  const reactionBadge = locateReply(page, commentContent).getByRole("button", {
    name: new RegExp(emoji),
  });
  await expect(reactionBadge).toBeVisible();
  await awaitServerMutations(page);

  return {
    deleteReaction: async () => {
      const badge = locateReply(page, commentContent).getByRole("button", {
        name: new RegExp(emoji),
      });
      await badge.click();
      await expect(badge).not.toBeVisible();
      await awaitServerMutations(page);
    },
  };
};
