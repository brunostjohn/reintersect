import { expect, type Locator, type Page } from "@playwright/test";
import { expectPostsSurface } from "$e2e/fixtures/circleSurface";
import { shortId } from "$e2e/fixtures/shortId";
import { fillEditor } from "$e2e/fixtures/tiptap";

const ROW_ACTION_ATTEMPT_TIMEOUT_MS = 5000;
const ROW_ACTION_RETRY_TIMEOUT_MS = 30_000;

/** Locates a top-level reply card by its text content. */
const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

/** Locates a sub-reply element by its text content. */
const locateSubreply = (page: Page, text: string) =>
  page.locator('[id*="-subreply-"]').filter({ hasText: text }).first();

interface RowActionOptions {
  page: Page;
  row: Locator;
  action: Locator;
}

const hoverRowAndClick = async ({ page, row, action }: RowActionOptions) => {
  await page.mouse.move(0, 0);
  await row.hover({ timeout: ROW_ACTION_ATTEMPT_TIMEOUT_MS });
  await action.click({ timeout: ROW_ACTION_ATTEMPT_TIMEOUT_MS });
};

const deleteOwnReply = async (page: Page, row: Locator) => {
  const moreOptions = row.getByTestId("replyMoreOptions");
  const deleteItem = page.getByRole("menuitem", { name: "Delete reply" });

  await expect(async () => {
    if (await deleteItem.isHidden()) await hoverRowAndClick({ page, row, action: moreOptions });

    await expect(deleteItem).toBeVisible({ timeout: ROW_ACTION_ATTEMPT_TIMEOUT_MS });
  }).toPass({ timeout: ROW_ACTION_RETRY_TIMEOUT_MS });

  await deleteItem.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete my reply" }).click();

  await expect(row).not.toBeVisible();
};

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

  const composer = await expectPostsSurface({
    page,
    postsOnly: page.getByTestId("post-floating-composer"),
    action: "replying through the post composer",
  });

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

  return { content, deleteComment: () => deleteOwnReply(page, locateReply(page, content)) };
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

  await expectPostsSurface({
    page,
    postsOnly: page.getByTestId("post-floating-composer"),
    action: "replying in a thread",
  });

  const parentReply = locateReply(page, parentCommentText);
  const replyButton = parentReply
    .getByRole("button")
    .filter({ has: page.locator(".lucide-reply") })
    .first();

  await expect(parentReply).toBeVisible();
  await expect(() => hoverRowAndClick({ page, row: parentReply, action: replyButton })).toPass({
    timeout: ROW_ACTION_RETRY_TIMEOUT_MS,
  });

  const threadComposer = page.getByTestId("post-floating-composer");
  await fillEditor({ locator: threadComposer, text: content });

  const sendButton = threadComposer.getByTestId("sendReplyButton");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

  const subreply = locateSubreply(page, content);
  await expect(subreply).toBeVisible();

  return { content, deleteReply: () => deleteOwnReply(page, locateSubreply(page, content)) };
};
