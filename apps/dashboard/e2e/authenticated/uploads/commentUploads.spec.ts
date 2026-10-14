import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  attachFile,
  test as baseTest,
  createCircle,
  createCommentThread,
  createPost,
  fillEditor,
  shortId,
  type TestCircle,
  testImagePath,
} from "$e2e/fixtures";

interface CommentUploadFixtures {
  commentCircle: TestCircle;
}

const test = baseTest.extend<CommentUploadFixtures>({
  commentCircle: async ({ workspaceActors }, use) => {
    const commentCircle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });

    await use(commentCircle);
    await commentCircle.deleteCircle();
  },
});

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const floatingComposer = (page: Page) => page.getByTestId("post-floating-composer");

const floatingEditor = (page: Page) =>
  floatingComposer(page).getByRole("textbox", { name: "Reply", exact: true });

const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

const expectImageLoaded = async (image: Locator) => {
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => ({
        decoded: element.complete && element.naturalWidth > 0,
        uploaded: !(element.currentSrc || element.src).startsWith("blob:"),
        rendered: getComputedStyle(element).opacity !== "0",
      })),
    )
    .toEqual({ decoded: true, uploaded: true, rendered: true });
};

const attachScreenshot = async (page: Page, testInfo: TestInfo, name: string) => {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  await testInfo.attach(name, { path, contentType: "image/png" });
};

const openThreadTarget = async (page: Page, rootReplyId: string) => {
  const reply = page.locator(`#reply-${rootReplyId}`);
  await expect(reply).toBeVisible({ timeout: 30_000 });
  await reply.hover();

  const replyButton = reply.getByRole("button", { name: "Reply", exact: true });
  await expect(replyButton).toBeVisible();
  await replyButton.click();
  await expect(
    floatingComposer(page).getByRole("button", { name: /^Replying to .+’s thread$/u }),
  ).toBeVisible();
};

test.describe("File uploads in comments", () => {
  test.describe.configure({ timeout: 120_000 });

  test("keeps the draft when attachment selection is canceled, then succeeds", async ({
    adminPage,
    commentCircle,
    workspaceActors,
  }, testInfo) => {
    for (const viewport of VIEWPORTS) {
      await adminPage.setViewportSize(viewport);
      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle: commentCircle,
        content: `Testing canceled comment upload ${shortId()}`,
        title: `Comment Upload Selection ${shortId()}`,
      });
      await post.navigateTo({ page: adminPage });

      const composer = floatingComposer(adminPage);
      const editor = floatingEditor(adminPage);
      const draft = `Keep this ${viewport.name} draft while choosing an image.`;
      await fillEditor({ locator: composer, text: draft });

      const fileChooserPromise = adminPage.waitForEvent("filechooser");
      await composer.getByRole("button", { name: "Attach file", exact: true }).click();
      const fileChooser = await fileChooserPromise;
      await fileChooser.setFiles([]);

      await expect(editor).toContainText(draft);
      await expect(
        composer.getByRole("img", { name: "gooseProfile.png", exact: true }),
      ).toHaveCount(0);

      await attachFile({
        page: adminPage,
        filePath: testImagePath,
        attachButton: composer.getByRole("button", { name: "Attach file", exact: true }),
      });
      await expectImageLoaded(composer.getByRole("img", { name: "gooseProfile.png", exact: true }));
      await expect(editor).toContainText(draft);
      await expect(composer.getByTestId("sendReplyButton")).toBeEnabled();

      await attachScreenshot(adminPage, testInfo, `comment-upload-selection-${viewport.name}`);
    }
  });

  test("retains the uploaded attachment across targets and sends to another actor", async ({
    adminPage,
    commentCircle,
    userPage,
    workspaceActors,
  }, testInfo) => {
    for (const viewport of VIEWPORTS) {
      await adminPage.setViewportSize(viewport);
      await userPage.setViewportSize(viewport);

      const post = await createPost({
        authorMemberId: workspaceActors.admin.memberId,
        circle: commentCircle,
        content: `Testing durable comment upload ${shortId()}`,
        title: `Comment Upload Durable ${shortId()}`,
      });
      const thread = await createCommentThread({
        authorMemberId: workspaceActors.admin.memberId,
        post,
        rootContent: `Thread target ${shortId()}`,
      });
      await post.navigateTo({ page: adminPage });

      const composer = floatingComposer(adminPage);
      const editor = floatingEditor(adminPage);
      const content = `Durable image reply from ${viewport.name} ${shortId()}`;
      await fillEditor({ locator: composer, text: content });
      await attachFile({
        page: adminPage,
        filePath: testImagePath,
        attachButton: composer.getByRole("button", { name: "Attach file", exact: true }),
      });

      const attachment = composer.getByRole("img", { name: "gooseProfile.png", exact: true });
      await expectImageLoaded(attachment);
      await expect(composer.getByTestId("sendReplyButton")).toBeEnabled();

      await openThreadTarget(adminPage, thread.rootReply.id);
      await expect(editor).toContainText(content);
      await expect(attachment).toBeVisible();

      await composer.getByRole("button", { name: "Reply to post instead", exact: true }).click();
      await expect(editor).toContainText(content);
      await expect(attachment).toBeVisible();
      await attachScreenshot(adminPage, testInfo, `comment-upload-target-switch-${viewport.name}`);

      await composer.getByTestId("sendReplyButton").click();
      const adminReply = locateReply(adminPage, content);
      await expect(adminReply).toBeVisible();
      await expectImageLoaded(
        adminReply.getByRole("img", { name: "gooseProfile.png", exact: true }),
      );
      await post.navigateTo({ page: userPage });
      const userReply = locateReply(userPage, content);
      await expect(userReply).toBeVisible({ timeout: 30_000 });
      await expectImageLoaded(
        userReply.getByRole("img", { name: "gooseProfile.png", exact: true }),
      );
      await userReply
        .getByRole("img", { name: "gooseProfile.png", exact: true })
        .scrollIntoViewIfNeeded();
      await attachScreenshot(userPage, testInfo, `comment-upload-second-actor-${viewport.name}`);
    }
  });
});
