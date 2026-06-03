import { expect, type Page } from "@playwright/test";
import { shortId } from "./shortId";
import { fillEditor } from "./tiptap";

interface MakePostOptions {
  page: Page;
  circle: string;
  postTitle: string;
  postContent: string;
  redirectToCircleAfterCreate?: boolean;
}

export const makePost = async ({
  page,
  circle,
  postTitle,
  postContent,
  redirectToCircleAfterCreate = false,
}: MakePostOptions) => {
  const title = `${postTitle} ${shortId()}`;

  if (page.url() !== `/circles/${circle}`) {
    await page.goto(`/circles/${circle}`, { waitUntil: "load" });
  }

  await expect(page).toHaveURL(`/circles/${circle}`);

  await expect(page.getByTestId("circleComposerButton")).toBeVisible();

  await page.getByTestId("circleComposerButton").click();

  await page.getByRole("dialog").waitFor();
  const titleEditor = page.getByTestId("titleEditor");
  const contentEditor = page.getByTestId("contentEditor");

  const btn = page.getByRole("button", { name: /^Start Conversation/ });

  await fillEditor({ locator: titleEditor, text: title });
  await expect(btn).toBeDisabled();
  await fillEditor({ locator: contentEditor, text: postContent });
  await expect(btn).toBeEnabled();

  await btn.click();

  await page
    .getByRole("dialog")
    .filter({ hasText: /Create new conversation/i })
    .waitFor({ state: "hidden" });

  await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

  await expect(page.getByTestId("postTitle").getByText(title)).toBeVisible();
  await expect(page.getByTestId("postContent").getByText(postContent)).toBeVisible();

  await expect(page.getByRole("dialog")).not.toBeVisible();

  const dbPostId = await page.evaluate(() => window.location.pathname.split("/").pop() as string);

  if (redirectToCircleAfterCreate) {
    await page.goto(`/circles/${circle}`, { waitUntil: "load" });
    await expect(page).toHaveURL(`/circles/${circle}`);
  }

  const postUrl = page.url();

  const deletePost = async () => {
    await page.goto(`/circles/${circle}/conversation/${dbPostId}`, { waitUntil: "load" });
    await expect(page).toHaveURL(`/circles/${circle}/conversation/${dbPostId}`);

    await page.locator("svelte=PostActionsDropdown").click();

    await page.getByRole("menuitem", { name: /delete/i }).waitFor();
    await page.getByRole("menuitem", { name: /delete/i }).click();

    await page.getByRole("alertdialog").waitFor();
    const confirmDeleteButton = page
      .locator("svelte=alert-dialog-action")
      .filter({ hasText: /Delete/i })
      .first();
    await expect(confirmDeleteButton).toBeVisible();
    await confirmDeleteButton.click();

    await expect(page).toHaveURL(`/circles/${circle}`, { timeout: 10_000 });
    await expect(
      page.locator("svelte=MessageBoardPostPreview").filter({ hasText: title }),
    ).toHaveCount(0, { timeout: 30_000 });
  };

  return { title, deletePost, postUrl };
};
