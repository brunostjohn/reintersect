import { expect, type Page } from "@playwright/test";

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
  await expect(postPreview).toBeVisible();

  await postPreview.locator("svelte=MessageBoardPostActions").locator(".lucide-smile-plus").click();

  await expect(
    page
      .locator("svelte=EmojiPicker")
      .filter({ hasText: "Smileys & People" })
      .locator("div .w-fit"),
  ).toBeVisible();
  await expect(page.locator("#people")).toBeVisible();

  await page.locator("svelte=EmojiCategory").getByRole("button", { name: emoji }).click();

  const reactionButton = postPreview.getByRole("button", { name: new RegExp(emoji) });
  await expect(reactionButton).toBeVisible();

  return {
    deleteReaction: async () => {
      await postPreview.getByRole("button", { name: new RegExp(emoji) }).click();

      await expect(postPreview.getByRole("button", { name: new RegExp(emoji) })).not.toBeVisible();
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
  await expect(postPreviewLink).toBeVisible();
  const href = await postPreviewLink.getAttribute("href");
  if (!href) throw new Error("Expected post preview link to have an href attribute");
  await page.goto(href, { waitUntil: "load" });

  await page.locator("svelte=Actions").click();

  await expect(
    page
      .locator("svelte=EmojiPicker")
      .filter({ hasText: "Smileys & People" })
      .locator("div .w-fit"),
  ).toBeVisible();
  await expect(page.locator("#people")).toBeVisible();

  await page.locator("svelte=EmojiCategory").getByRole("button", { name: emoji }).click();

  await expect(
    page.locator("svelte=PostView").getByRole("button", { name: new RegExp(emoji) }),
  ).toBeVisible();

  return {
    deleteReaction: async () => {
      await page
        .locator("svelte=PostView")
        .getByRole("button", { name: new RegExp(emoji) })
        .click();
      await expect(
        page.locator("svelte=PostView").getByRole("button", { name: new RegExp(emoji) }),
      ).not.toBeVisible();
    },
  };
};
