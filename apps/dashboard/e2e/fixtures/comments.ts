import { expect, type Page } from "@playwright/test";
import { shortId } from "$e2e/fixtures/shortId";
import { fillEditor } from "$e2e/fixtures/tiptap";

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

  const composer = page.getByTestId("post-floating-composer");

  const replyToPostButton = composer.getByRole("button", {
    name: "Reply to post instead",
    exact: true,
  });
  if (await replyToPostButton.count()) await replyToPostButton.click();

  await fillEditor({ locator: composer, text: content });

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

    await page.getByRole("menuitem", { name: "Delete reply" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();

    await expect(target).not.toBeVisible();
  };

  return { content, deleteComment };
};

interface MakeThreadReplyOptions {
  page: Page;
  parentCommentText: string;
  content?: string;
}

/**
 * Creates a threaded sub-reply on an existing top-level comment.
 * Asserts the page is on a post conversation URL and the parent comment is visible.
 */
export const makeThreadReply = async ({
  page,
  parentCommentText,
  content: rawContent,
}: MakeThreadReplyOptions) => {
  await expect(page).toHaveURL(/\/circles\/[^/]+\/conversation\/[^/]+/);

  const content = rawContent ?? `E2E thread reply ${shortId()}`;

  const parentReply = locateReply(page, parentCommentText);

  await expect(parentReply).toBeVisible();
  await parentReply.hover();

  const replyButton = parentReply
    .getByRole("button")
    .filter({ has: page.locator(".lucide-reply") })
    .first();
  await expect(replyButton).toBeVisible();
  await replyButton.click();

  const threadComposer = page.getByTestId("post-floating-composer");
  await fillEditor({ locator: threadComposer, text: content });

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

    await page.getByRole("menuitem", { name: "Delete reply" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();

    await expect(target).not.toBeVisible();
  };

  return { content, deleteReply };
};
