import { expect, type Locator, type Page } from "@playwright/test";
import {
  addMemberToCircle,
  deleteCircle,
  fillEditor,
  makeCircle,
  navigateToPerson,
  shortId,
  test,
} from "$e2e/fixtures";

const FABIA_MEMBER_ID = "g3fqi8eda9sbsg1jd437idum";
const BRUNO_MEMBER_ID = "cmao46f7y0000slj3wzgzqbb2";

const mockFabiaMention = async (page: Page) => {
  await page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 1,
        hits: [
          {
            id: FABIA_MEMBER_ID,
            name: "Fabia Becaus",
            subtitle: "CEO / Co-founder",
            _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          },
        ],
        limit: 20,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );
};

const insertFabiaMention = async (page: Page, editor: Locator) => {
  const textbox = editor.getByRole("textbox");
  await textbox.click();
  await textbox.pressSequentially("@fabia");
  await expect(page.getByText("Fabia Becaus", { exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
};

const expectMentionNotification = async (
  page: Page,
  source: "post" | "comment" | "message",
  sourceTitle?: string,
) => {
  await page.goto("/", { waitUntil: "load" });
  const phrases = {
    message: "mentioned you in a direct message",
    comment: "mentioned you in a reply to",
    post: "mentioned you in",
  } as const;
  const phrase = phrases[source];
  const notification = page
    .getByRole("link")
    .filter({ hasText: phrase })
    .filter({ hasText: sourceTitle })
    .first();
  await expect(notification).toBeVisible({ timeout: 30_000 });
  return notification;
};

test.describe("mentions", () => {
  let circleSlug = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage }) => {
    ({ slug: circleSlug, name: circleName } = await makeCircle({ page: adminPage }));
    await addMemberToCircle({ page: adminPage, circleSlug });
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circleSlug });
  });

  test("persists a post mention and delivers a navigable notification", async ({
    adminPage,
    userPage,
  }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    const title = `Mention delivery ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });
    await insertFabiaMention(adminPage, adminPage.getByTestId("contentEditor"));
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(" please review");
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const mention = adminPage.getByRole("button", { name: "Person mention: Fabia Becaus" });
    await expect(mention).toBeVisible();
    await adminPage.reload({ waitUntil: "load" });
    await expect(mention).toBeVisible();

    const notification = await expectMentionNotification(userPage, "post", title);
    await notification.click();
    await expect(userPage.getByTestId("postTitle").getByText(title)).toBeVisible();
  });

  test("copies a rendered mention back into a composer", async ({ adminPage }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({
      locator: adminPage.getByTestId("titleEditor"),
      text: `Copy mention ${shortId()}`,
    });
    await insertFabiaMention(adminPage, adminPage.getByTestId("contentEditor"));
    const trailingText = ` copy destination ${shortId()}`;
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(trailingText);
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    await expect(
      postContent.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
    await postContent
      .locator("p")
      .first()
      .evaluate((paragraph) => {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        selection?.removeAllRanges();
        selection?.addRange(range);
      });
    await adminPage.keyboard.press("ControlOrMeta+c");

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");
    await commentComposer.getByRole("textbox").click();
    await adminPage.keyboard.press("ControlOrMeta+v");

    await expect(
      commentComposer.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
    await expect(
      commentComposer.locator(`.mention-chip[data-mention-id="${FABIA_MEMBER_ID}"]`),
    ).toBeVisible();
    await expect(commentComposer).toContainText(trailingText.trim());
  });

  test("delivers comment and direct-message mention notifications", async ({
    adminPage,
    userPage,
  }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: `Reply ${shortId()}` });
    await fillEditor({ locator: adminPage.getByTestId("contentEditor"), text: "Reply target" });
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const commentComposer = adminPage.locator("svelte=CreateNewPostReply");
    await insertFabiaMention(adminPage, commentComposer);
    await commentComposer.getByRole("textbox").pressSequentially(" comment mention");
    await commentComposer.getByTestId("sendReplyButton").click();
    await expectMentionNotification(userPage, "comment");

    await navigateToPerson({ page: adminPage, personName: "Fabia" });
    await insertFabiaMention(adminPage, adminPage.locator("body"));
    await adminPage
      .locator("body")
      .getByRole("textbox")
      .last()
      .pressSequentially(" message mention");
    await adminPage.getByTestId("sendMessageButton").click();
    const notification = await expectMentionNotification(userPage, "message");
    await notification.click();
    await expect(userPage).toHaveURL(`/people/${BRUNO_MEMBER_ID}`);
  });
});
