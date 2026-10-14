import { expect, type Locator, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  createPost,
  deleteCurrentPost,
  fillEditor,
  selectTextIn,
  shortId,
  type TestCircle,
  test,
} from "$e2e/fixtures";
import { makeComment } from "$e2e/fixtures/comments";

const POST_CONTENT = "Shipping the billing migration needs a rollback plan first";
const POST_QUOTE = "billing migration";
const REPLY_QUOTE = "staging database";

interface TypeAfterQuoteOptions {
  page: Page;
  composer: Locator;
  text: string;
}

const typeAfterQuote = async ({ page, composer, text }: TypeAfterQuoteOptions) => {
  await composer.locator(".ProseMirror > p").last().click();
  await page.keyboard.type(text);
  await expect(composer.getByRole("textbox")).toContainText(text);
};

interface CopyTextInOptions {
  page: Page;
  locator: Locator;
  text: string;
}

const copyTextIn = async ({ page, locator, text }: CopyTextInOptions) => {
  await selectTextIn({ page, locator, text });
  await page.keyboard.press("ControlOrMeta+c");
};

const topLevelReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]:not([id*="-subreply-"])').filter({ hasText: text }).first();

const subreply = (page: Page, text: string) =>
  page.locator('[id*="-subreply-"]').filter({ hasText: text }).first();

const quoteReplyToReply = async (page: Page) => {
  const { content } = await makeComment({
    page,
    content: `Let us rehearse on the ${REPLY_QUOTE} before Friday ${shortId()}`,
  });
  const source = topLevelReply(page, content);
  const replyId = (await source.getAttribute("id"))?.replace(/^reply-/, "");
  if (!replyId) throw new Error("The reply has no id");

  await awaitServerMutations(page);
  const rect = await selectTextIn({
    page,
    locator: source.locator('[data-anchor-kind="reply"]'),
    text: REPLY_QUOTE,
  });
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2, { button: "right" });
  await page.getByRole("menuitem", { name: "Reply to this" }).click();
  await expect(page.getByRole("menu")).toBeHidden();

  const composer = page.getByTestId("post-floating-composer");
  await expect(composer.locator("blockquote[data-quote]")).toContainText(REPLY_QUOTE);

  const line = `Agreed, booking it ${shortId()}`;
  await typeAfterQuote({ page, composer, text: line });
  await composer.getByTestId("sendReplyButton").click();

  const sent = subreply(page, line);
  await expect(sent).toBeVisible();

  return { replyId, sent, source };
};

test.describe("Reply to this", () => {
  let circle: TestCircle;
  let ownerMemberId = "";

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });
    ownerMemberId = workspaceActors.admin.memberId;
  });

  test.afterAll(() => circle.deleteCircle());

  test("quotes selected post text into the bottom composer", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await selectTextIn({
      page: adminPage,
      locator: adminPage.locator('[data-anchor-kind="post"]'),
      text: POST_QUOTE,
    });
    const reply = adminPage.getByRole("button", { name: "Reply quoting the selected text" });
    await expect(reply).toBeVisible();
    await reply.click();

    const composer = adminPage.getByTestId("post-floating-composer");
    await expect(composer.locator("blockquote[data-quote]")).toContainText(POST_QUOTE);

    const line = `Owning the rollback plan ${shortId()}`;
    await typeAfterQuote({ page: adminPage, composer, text: line });
    await composer.getByTestId("sendReplyButton").click();

    const sent = topLevelReply(adminPage, line);
    const quote = sent.locator("blockquote[data-quote]");
    await expect(quote.locator(".rei-quote-body")).toContainText(POST_QUOTE);
    await expect(quote.locator("a.rei-quote-source")).toHaveAttribute("href", post.url);
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("quotes selected reply text into that reply's thread", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    const { replyId, sent } = await quoteReplyToReply(adminPage);

    const quote = sent.locator("blockquote[data-quote]");
    await expect(quote.locator(".rei-quote-body")).toContainText(REPLY_QUOTE);
    await expect(quote.locator("a.rei-quote-source")).toHaveAttribute(
      "href",
      `${post.url}#reply-${replyId}`,
    );
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("the quote's source link jumps to the quoted reply", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    const { replyId, sent, source } = await quoteReplyToReply(adminPage);
    await awaitServerMutations(adminPage);

    await sent.locator("blockquote[data-quote] a.rei-quote-source").click();

    await expect(adminPage).toHaveURL(`${post.url}#reply-${replyId}`);
    await expect(source).toBeInViewport();
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("pastes a copied passage into a reply as a quote", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await copyTextIn({
      page: adminPage,
      locator: adminPage.locator('[data-anchor-kind="post"]'),
      text: POST_QUOTE,
    });
    const composer = adminPage.getByTestId("post-floating-composer");
    await composer.getByRole("textbox").click();
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(composer.locator("blockquote[data-quote]")).toContainText(POST_QUOTE);

    const line = `Pasting the plan in ${shortId()}`;
    await typeAfterQuote({ page: adminPage, composer, text: line });
    await composer.getByTestId("sendReplyButton").click();

    const sent = topLevelReply(adminPage, line);
    const quote = sent.locator("blockquote[data-quote]");
    await expect(quote.locator(".rei-quote-body")).toContainText(POST_QUOTE);
    await expect(quote.locator("a.rei-quote-source")).toHaveAttribute("href", post.url);
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("keeps a pasted passage inline mid-sentence", async ({ adminPage }) => {
    const post = await createPost({ authorMemberId: ownerMemberId, circle, content: POST_CONTENT });
    await post.navigateTo({ page: adminPage });

    await copyTextIn({
      page: adminPage,
      locator: adminPage.locator('[data-anchor-kind="post"]'),
      text: POST_QUOTE,
    });
    const composer = adminPage.getByTestId("post-floating-composer");
    const lead = `Before the ${shortId()}`;
    await fillEditor({ locator: composer, text: lead });
    await adminPage.keyboard.type(" ");
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(composer.getByRole("textbox")).toContainText(`${lead} ${POST_QUOTE}`);
    await expect(composer.locator("blockquote[data-quote]")).toHaveCount(0);

    await composer.getByTestId("sendReplyButton").click();

    const sent = topLevelReply(adminPage, lead);
    await expect(sent).toContainText(`${lead} ${POST_QUOTE}`);
    await expect(sent.locator("blockquote[data-quote]")).toHaveCount(0);
    await awaitServerMutations(adminPage);

    await post.deletePost();
  });

  test("quotes another conversation in a new post", async ({ adminPage }) => {
    const source = await createPost({
      authorMemberId: ownerMemberId,
      circle,
      content: POST_CONTENT,
    });
    await source.navigateTo({ page: adminPage });

    await copyTextIn({
      page: adminPage,
      locator: adminPage.locator('[data-anchor-kind="post"]'),
      text: POST_QUOTE,
    });

    await circle.navigateTo({ page: adminPage });
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    const title = `Quoting the migration ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });

    const content = adminPage.getByTestId("contentEditor");
    await content.getByRole("textbox").click();
    await adminPage.keyboard.press("ControlOrMeta+v");
    await expect(content.locator("blockquote[data-quote]")).toContainText(POST_QUOTE);

    const line = `Picking this up here ${shortId()}`;
    await typeAfterQuote({ page: adminPage, composer: content, text: line });
    await dialog.getByRole("button", { name: /^Post$/ }).click();
    await expect(dialog).toBeHidden();
    await expect(adminPage).toHaveURL(new RegExp(`/circles/${circle.slug}/conversation/.+`));

    const body = adminPage.getByTestId("postContent").filter({ hasText: line });
    const quote = body.locator("blockquote[data-quote]");
    await expect(quote.locator(".rei-quote-body")).toContainText(POST_QUOTE);
    await expect(quote.locator("a.rei-quote-source")).toHaveAttribute("href", source.url);
    await awaitServerMutations(adminPage);

    await deleteCurrentPost({ page: adminPage, circle: circle.slug, title });
    await source.deletePost();
  });
});
