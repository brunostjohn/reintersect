import { expect, type Page } from "@playwright/test";
import { clickEmojiPickerButton } from "./emojiPicker";
import { awaitServerMutations } from "./serverMutations";

const DEFAULT_EMOJI = "😂";

interface MakePostReactionFromCircleViewOptions {
  page: Page;
  title: string;
  emoji?: string;
}

const makePostReactionFromCircleView = async ({
  page,
  title,
  emoji = DEFAULT_EMOJI,
}: MakePostReactionFromCircleViewOptions) => {
  await expect(page).toHaveURL(/\/circles\/.+/);

  const postPreview = page
    .locator("svelte=MessageBoardPostPreview")
    .filter({ hasText: title })
    .first();
  await expect(postPreview).toBeVisible({ timeout: 30_000 });

  await postPreview.locator("svelte=MessageBoardPostActions").locator(".lucide-smile-plus").click();

  await clickEmojiPickerButton(page, emoji);

  const reactionButton = postPreview.getByRole("button", { name: new RegExp(emoji) });
  await expect(reactionButton).toBeVisible();
  await awaitServerMutations(page);

  return {
    deleteReaction: async () => {
      await postPreview.getByRole("button", { name: new RegExp(emoji) }).click();

      await expect(postPreview.getByRole("button", { name: new RegExp(emoji) })).not.toBeVisible();
      await awaitServerMutations(page);
    },
  };
};

interface MakePostReactionOptions {
  fromCircleView?: boolean;
  page: Page;
  title: string;
  circle: string;
  emoji?: string;
}

export const makePostReaction = async ({
  fromCircleView = false,
  page,
  title,
  circle,
  emoji = DEFAULT_EMOJI,
}: MakePostReactionOptions) => {
  if (fromCircleView) {
    return await makePostReactionFromCircleView({ page, title, emoji });
  }

  await page.goto(`/circles/${circle}`, { waitUntil: "load" });
  await expect(page).toHaveURL(`/circles/${circle}`);

  const postPreviewLink = page
    .locator("svelte=MessageBoardPostPreview")
    .filter({ hasText: title })
    .first();
  await expect(postPreviewLink).toBeVisible({ timeout: 30_000 });
  const href = await postPreviewLink.getAttribute("href");
  if (!href) throw new Error("Expected post preview link to have an href attribute");
  await page.goto(href, { waitUntil: "load" });

  await page.locator("svelte=Actions").getByRole("button", { name: "Add reaction" }).click();

  await clickEmojiPickerButton(page, emoji);

  await expect(
    page.locator("svelte=PostView").getByRole("button", { name: new RegExp(emoji) }),
  ).toBeVisible();
  await awaitServerMutations(page);

  return {
    deleteReaction: async () => {
      await page
        .locator("svelte=PostView")
        .getByRole("button", { name: new RegExp(emoji) })
        .click();
      await expect(
        page.locator("svelte=PostView").getByRole("button", { name: new RegExp(emoji) }),
      ).not.toBeVisible();
      await awaitServerMutations(page);
    },
  };
};
