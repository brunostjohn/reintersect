import { expect, type Page } from "@playwright/test";
import { shortId } from "$e2e/fixtures/shortId";

/** Locates a top-level reply card by its text content. */
const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

/** Locates a sub-reply element by its text content. */
const locateSubreply = (page: Page, text: string) =>
  page.locator('[id*="-subreply-"]').filter({ hasText: text }).first();

/**
 * Creates a top-level comment on the currently open post page.
 * Asserts the page is on a post conversation URL before interacting.
 */
export const makeComment = async ({
  page,
  content: rawContent,
}: {
  page: Page;
  content?: string;
}) => {
  await expect(page).toHaveURL(/\/circles\/[^/]+\/conversation\/[^/]+/);

  const content = rawContent ?? `E2E comment ${shortId()}`;

  const composer = page.locator("svelte=CreateNewPostReply");
  const editor = composer.locator("[contenteditable]");

  await expect(editor).toBeVisible();
  await editor.fill(content);

  const sendButton = composer.getByTestId("sendReplyButton");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  const reply = locateReply(page, content);
  await expect(reply).toBeVisible();

  const deleteComment = async () => {
    const target = locateReply(page, content);
    await target.hover();

    const ellipsis = target.getByTestId("replyMoreOptions");
    await expect(ellipsis).toBeVisible();
    await ellipsis.click();

    await page.getByRole("menuitem", { name: /^Delete$/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();

    await expect(target).not.toBeVisible();
  };

  return { content, deleteComment };
};

/**
 * Creates a threaded sub-reply on an existing top-level comment.
 * Asserts the page is on a post conversation URL and the parent comment is visible.
 */
export const makeThreadReply = async ({
  page,
  parentCommentText,
  content: rawContent,
}: {
  page: Page;
  parentCommentText: string;
  content?: string;
}) => {
  await expect(page).toHaveURL(/\/circles\/[^/]+\/conversation\/[^/]+/);

  const content = rawContent ?? `E2E thread reply ${shortId()}`;

  const parentReply = locateReply(page, parentCommentText);

  await expect(parentReply).toBeVisible();
  await parentReply.hover();

  const replyButton = parentReply.locator(".lucide-reply");
  await expect(replyButton).toBeVisible();
  await replyButton.click();

  const threadComposer = page.locator("svelte=CreateNewThreadReply");
  const editor = threadComposer.locator("[contenteditable]");
  await expect(editor).toBeVisible();
  await editor.fill(content);

  const sendButton = threadComposer.getByTestId("sendReplyButton");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  const subreply = locateSubreply(page, content);
  await expect(subreply).toBeVisible();

  const deleteReply = async () => {
    const target = locateSubreply(page, content);
    await target.hover();

    const ellipsis = target.getByTestId("replyMoreOptions");
    await expect(ellipsis).toBeVisible();
    await ellipsis.click();

    await page.getByRole("menuitem", { name: /^Delete$/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();

    await expect(target).not.toBeVisible();
  };

  return { content, deleteReply };
};
