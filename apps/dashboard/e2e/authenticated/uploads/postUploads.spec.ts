import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  attachFile,
  deleteCircle,
  fillEditor,
  makeCircle,
  shortId,
  test,
  testFilePath,
  testImagePath,
  testNonAsciiImagePath,
} from "$e2e/fixtures";

test.describe("File uploads in posts", () => {
  let circle = "";
  let circleName = "";

  test.beforeAll(async ({ adminPage, workspaceActors }) => {
    ({ slug: circle, name: circleName } = await makeCircle({ page: adminPage }));
    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle,
      members: [workspaceActors.user],
    });
  });

  test.afterAll(async ({ adminPage }) => {
    await deleteCircle({ page: adminPage, name: circleName, slug: circle });
  });

  test("admin can create a post with an image attachment", async ({ adminPage }) => {
    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });

    await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible();
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const titleEditor = adminPage.getByTestId("titleEditor");
    const title = `Image Upload ${shortId()}`;

    await fillEditor({ locator: titleEditor, text: title });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page: adminPage, filePath: testImagePath, attachButton });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postView = adminPage.locator("svelte=PostView");
    const uploadedImage = postView.getByRole("img", { name: "gooseProfile.png" });
    await expect(uploadedImage).toBeVisible();
    await expect
      .poll(() => uploadedImage.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await expect(adminPage.getByText("Failed to load image")).not.toBeVisible();
  });

  test("admin can upload image with non-ASCII macOS filename", async ({ adminPage }) => {
    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });

    await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible();
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const titleEditor = adminPage.getByTestId("titleEditor");
    const title = `Non-ASCII Upload ${shortId()}`;

    await fillEditor({ locator: titleEditor, text: title });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page: adminPage, filePath: testNonAsciiImagePath, attachButton });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postView = adminPage.locator("svelte=PostView");
    // The sanitized filename replaces U+202F with a regular space
    await expect(
      postView.getByRole("img", { name: /Screenshot 2026-05-01 at 3\.07\.57\s*PM\.png/ }),
    ).toBeVisible();
  });

  test("admin can create a post with a file attachment", async ({ adminPage }) => {
    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });

    await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible();
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const titleEditor = adminPage.getByTestId("titleEditor");
    const title = `File Upload ${shortId()}`;

    await fillEditor({ locator: titleEditor, text: title });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page: adminPage, filePath: testFilePath, attachButton });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postView = adminPage.locator("svelte=PostView");
    await expect(postView.getByText("test-file.txt")).toBeVisible();
    await expect(postView.getByText("41 B")).toBeVisible();
  });

  test("file in a post is visible to another circle member", async ({ adminPage, userPage }) => {
    await adminPage.goto(`/circles/${circle}`, { waitUntil: "load" });

    await expect(adminPage.getByTestId("circleComposerButton")).toBeVisible();
    await adminPage.getByTestId("circleComposerButton").click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.waitFor();

    const titleEditor = adminPage.getByTestId("titleEditor");
    const title = `Cross-user Upload ${shortId()}`;

    await fillEditor({ locator: titleEditor, text: title });

    const attachButton = dialog.getByRole("button", { name: /Attach/ });
    await attachFile({ page: adminPage, filePath: testImagePath, attachButton });

    const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(adminPage).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

    const postUrl = adminPage.url();
    await userPage.goto(postUrl, { waitUntil: "load" });

    const postView = userPage.locator("svelte=PostView");
    await expect(postView.getByRole("img", { name: "gooseProfile.png" })).toBeVisible();
  });
});
