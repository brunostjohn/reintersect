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
  await expect(
    page.getByLabel("Mention suggestions").getByText("Fabia Becaus", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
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

  test("persists a post mention", async ({ adminPage }) => {
    await mockFabiaMention(adminPage);
    await adminPage.goto(`/circles/${circleSlug}`, { waitUntil: "load" });
    await adminPage.getByTestId("circleComposerButton").click();
    const title = `Mention delivery ${shortId()}`;
    const trailingText = ` please review ${shortId()}`;
    await fillEditor({ locator: adminPage.getByTestId("titleEditor"), text: title });
    await insertFabiaMention(adminPage, adminPage.getByTestId("contentEditor"));
    await adminPage
      .getByTestId("contentEditor")
      .getByRole("textbox")
      .pressSequentially(trailingText);
    await adminPage
      .getByRole("dialog")
      .getByRole("button", { name: /^Post$/ })
      .click();

    const postContent = adminPage.getByTestId("postContent").filter({ hasText: trailingText });
    const mention = postContent.getByRole("button", { name: "Person mention: Fabia Becaus" });
    await expect(mention).toBeVisible();
    await adminPage.reload({ waitUntil: "load" });
    await expect(mention).toBeVisible();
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
    await expect(commentComposer.getByRole("textbox")).toContainText(trailingText.trim());
  });

  test("keeps reply drafts scoped to the post when navigating through a mention", async ({
    adminPage,
  }) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await adminPage.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("drafts::")) {
          localStorage.removeItem(key);
        }
      }
    });

    await adminPage.goto("/circles/all-hands/conversation/mentions-all-hands-customer-notes", {
      waitUntil: "load",
    });

    const sourceComposer = adminPage.locator("svelte=CreateNewPostReply");
    const sourceTextbox = sourceComposer.getByRole("textbox");
    const draft = `Source post draft ${shortId()}`;
    await sourceTextbox.click();
    await sourceTextbox.pressSequentially(`${draft} @launch`);
    await expect(
      adminPage
        .getByLabel("Mention suggestions")
        .getByText("Launch retro: what we should keep for the next release", {
          exact: true,
        }),
    ).toBeVisible();
    await adminPage.keyboard.press("Enter");

    const postMention = adminPage.getByRole("button", {
      name: "Post mention: All Hands, Launch retro: what we should keep for the next release",
    });
    await postMention.focus();
    await adminPage.keyboard.press("Enter");
    await adminPage.getByRole("link", { name: "Open post" }).click();

    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-launch-retro",
    );
    await expect(adminPage.locator("svelte=CreateNewPostReply").getByRole("textbox")).toBeEmpty();

    await adminPage.goBack();
    await expect(adminPage).toHaveURL(
      "/circles/all-hands/conversation/mentions-all-hands-customer-notes",
    );
    await expect(sourceComposer.getByRole("textbox")).toContainText(draft);
  });

  test("persists comment and direct-message mentions", async ({ adminPage }) => {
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
    const commentText = ` comment mention ${shortId()}`;
    await commentComposer.getByRole("textbox").pressSequentially(commentText);
    await commentComposer.getByTestId("sendReplyButton").click();
    const comment = adminPage.locator('[id^="reply-"]').filter({ hasText: commentText }).first();
    await expect(
      comment.locator(`.mention-chip[data-mention-id="${FABIA_MEMBER_ID}"]`),
    ).toBeVisible();

    await navigateToPerson({ page: adminPage, personName: "Fabia" });
    await insertFabiaMention(adminPage, adminPage.locator("body"));
    const messageText = ` message mention ${shortId()}`;
    await adminPage.locator("body").getByRole("textbox").last().pressSequentially(messageText);
    await adminPage.getByTestId("sendMessageButton").click();
    const message = adminPage.getByTestId("messageGroup").filter({ hasText: messageText });
    await expect(
      message.getByRole("button", { name: "Person mention: Fabia Becaus" }),
    ).toBeVisible();
  });
});
