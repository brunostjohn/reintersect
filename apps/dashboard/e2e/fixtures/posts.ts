import { expect, type Page } from "@playwright/test";
import { expectPostsSurface } from "./circleSurface";
import { awaitServerMutations, settlePendingServerMutations } from "./serverMutations";
import { shortId } from "./shortId";
import { fillEditor } from "./tiptap";

interface MakePostThroughUIOptions {
  page: Page;
  circle: string;
  postTitle: string;
  postContent: string;
  redirectToCircleAfterCreate?: boolean;
}

interface DeleteCurrentPostOptions {
  page: Page;
  circle: string;
  title?: string;
}

export const openCircleComposer = async (page: Page) => {
  const composerButton = await expectPostsSurface({
    page,
    postsOnly: page.getByTestId("circleComposerButton"),
    action: "the conversation composer",
  });

  await composerButton.click();
  await page.getByRole("dialog").waitFor();
};

export const deleteCurrentPost = async ({ page, circle, title }: DeleteCurrentPostOptions) => {
  const moreOptionsButton = page
    .getByRole("article", { name: "Original post", exact: true })
    .getByRole("button", { name: "More options", exact: true });
  const deleteMenuItem = page.getByRole("menuitem", { name: "Delete conversation", exact: true });

  await moreOptionsButton.click();
  await expect(deleteMenuItem).toBeVisible();
  await deleteMenuItem.click();

  const deleteDialog = page.getByRole("alertdialog", { name: "Are you absolutely sure?" });
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole("button", { name: "Delete conversation", exact: true }).click();

  await expect(page).toHaveURL(`/circles/${circle}`, { timeout: 10_000 });

  if (title) {
    await expect(
      page.locator("svelte=MessageBoardPostPreview").filter({ hasText: title }),
    ).toHaveCount(0, { timeout: 30_000 });
  }
};

export const makePostThroughUI = async ({
  page,
  circle,
  postTitle,
  postContent,
  redirectToCircleAfterCreate = false,
}: MakePostThroughUIOptions) => {
  const title = `${postTitle} ${shortId()}`;

  if (page.url() !== `/circles/${circle}`) {
    await page.goto(`/circles/${circle}`, { waitUntil: "load" });
  }

  await expect(page).toHaveURL(`/circles/${circle}`);

  await openCircleComposer(page);

  const dialog = page.getByRole("dialog");
  const titleEditor = page.getByTestId("titleEditor");
  const contentEditor = page.getByTestId("contentEditor");

  const btn = dialog.getByRole("button", { name: /^Post$/ });

  await fillEditor({ locator: titleEditor, text: title });
  await expect(btn).toBeDisabled();
  await fillEditor({ locator: contentEditor, text: postContent });
  await expect(btn).toBeEnabled();

  await btn.click();

  await dialog.waitFor({ state: "hidden" });

  await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

  await expect(page.getByTestId("postTitle").getByText(title)).toBeVisible();
  await expect(page.getByTestId("postContent").getByText(postContent)).toBeVisible();

  await expect(dialog).not.toBeVisible();

  const dbPostId = await page.evaluate(() => window.location.pathname.split("/").pop() as string);

  if (redirectToCircleAfterCreate) {
    await awaitServerMutations(page);
    await page.goto(`/circles/${circle}`, { waitUntil: "load" });
    await expect(page).toHaveURL(`/circles/${circle}`);
    await expect(
      page.locator("svelte=MessageBoardPostPreview").filter({ hasText: title }).first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  const postUrl = page.url();

  const deletePost = async () => {
    await settlePendingServerMutations(page);
    await page.goto(`/circles/${circle}/conversation/${dbPostId}`, { waitUntil: "load" });
    await expect(page).toHaveURL(`/circles/${circle}/conversation/${dbPostId}`);

    await deleteCurrentPost({ page, circle, title });
  };

  return { title, deletePost, postUrl };
};
