import { expect, type Locator, type Page } from "@playwright/test";
import {
  attachFile,
  awaitServerMutations,
  test as base,
  createCircle,
  fillEditor,
  shortId,
  testAudioPath,
  testCodePath,
  testPdfPath,
} from "$e2e/fixtures";

const PDF_NAME = "sample.pdf";
const CODE_NAME = "sample.ts";
const AUDIO_NAME = "sample.mp3";
const PDF_THUMB_PATTERN = /\/asset\/image\/[a-z0-9]+\/sample\.pdf\?w=\d+&f=webp$/i;

const test = base.extend<{ circle: string }>({
  circle: async ({ workspaceActors }, use) => {
    const { slug, deleteCircle } = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await use(slug);
    } finally {
      await deleteCircle();
    }
  },
});

interface ComposeWithAttachmentOptions {
  page: Page;
  circle: string;
  filePath: string;
}

const composeWithAttachment = async ({ page, circle, filePath }: ComposeWithAttachmentOptions) => {
  await page.goto(`/circles/${circle}`, { waitUntil: "load" });

  await expect(page.getByTestId("circleComposerButton")).toBeVisible();
  await page.getByTestId("circleComposerButton").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();

  await fillEditor({ locator: page.getByTestId("titleEditor"), text: `Preview ${shortId()}` });

  const attachButton = dialog.getByRole("button", { name: /Attach/ });
  await attachFile({ page, filePath, attachButton });

  return dialog;
};

interface SubmitPostOptions {
  page: Page;
  dialog: Locator;
  circle: string;
}

const submitPost = async ({ page, dialog, circle }: SubmitPostOptions) => {
  const submitBtn = dialog.getByRole("button", { name: /^Post$/ });
  await expect(submitBtn).toBeEnabled();
  await submitBtn.click();

  await expect(page).toHaveURL(new RegExp(`.+/circles/${circle}/conversation/.+`));

  return page.locator("svelte=PostView");
};

test.describe("File previews in posts", () => {
  test("a PDF posts as a paged card with a worker-rendered thumbnail and opens in the document viewer", async ({
    adminPage,
    circle,
  }) => {
    test.setTimeout(180_000);

    const thumbnailRequest = adminPage.waitForRequest((request) =>
      PDF_THUMB_PATTERN.test(request.url()),
    );
    const dialog = await composeWithAttachment({ page: adminPage, circle, filePath: testPdfPath });

    await expect(dialog.getByText(/^PDF · .+ · 2 pages$/)).toBeVisible({ timeout: 30_000 });

    const postView = await submitPost({ page: adminPage, dialog, circle });

    await expect(postView.getByText(PDF_NAME, { exact: true })).toBeVisible();
    await expect(postView.getByText(/^PDF · .+ · 2 pages$/)).toBeVisible();

    const fileUploadId = (await postView.locator("file[data-id]").getAttribute("data-id")) ?? "";
    expect(fileUploadId).not.toBe("");

    const thumbnailUrl = new URL((await thumbnailRequest).url());
    expect(thumbnailUrl.pathname).toContain(`/asset/image/${fileUploadId}/`);
    const jsonUrl = new URL(thumbnailUrl);
    jsonUrl.searchParams.set("redirect", "false");

    await expect
      .poll(
        async () => {
          const response = await adminPage.request.get(jsonUrl.href);
          if (!response.ok()) return { status: response.status() };
          return (await response.json()) as { url: string; pending: boolean };
        },
        { timeout: 90_000, intervals: [1000, 2000, 3000] },
      )
      .toMatchObject({ pending: false });

    const completed = (await (await adminPage.request.get(jsonUrl.href)).json()) as {
      url: string;
      pending: boolean;
    };
    expect(new URL(completed.url).pathname).toMatch(
      new RegExp(`/variants/${fileUploadId}/w\\d+\\.webp$`),
    );

    await adminPage.reload({ waitUntil: "load" });

    const reloadedPost = adminPage.locator("svelte=PostView");
    const openPdf = reloadedPost.getByRole("button", { name: `Open ${PDF_NAME}`, exact: true });
    const thumbnail = openPdf.locator("img");

    await expect(openPdf).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        () =>
          thumbnail.evaluate((element: HTMLImageElement) => ({
            loaded: element.complete && element.naturalWidth > 0,
            currentSrc: element.currentSrc,
          })),
        { timeout: 30_000 },
      )
      .toMatchObject({ loaded: true, currentSrc: thumbnailUrl.href });
    await expect(openPdf).toBeEnabled();

    await openPdf.click();

    const viewer = adminPage.getByRole("dialog", { name: "Document viewer" });

    await expect(viewer).toBeVisible();
    await expect(viewer.getByRole("navigation", { name: "Page thumbnails" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(viewer.getByText("Page 1 of 2", { exact: true }).first()).toBeVisible();

    await adminPage.keyboard.press("ArrowRight");

    await expect(viewer.getByText("Page 2 of 2", { exact: true }).first()).toBeVisible();

    await adminPage.keyboard.press("Escape");

    await expect(viewer).toBeHidden();
    await awaitServerMutations(adminPage);
  });

  test("a TypeScript file posts as an inline code block", async ({ adminPage, circle }) => {
    const dialog = await composeWithAttachment({ page: adminPage, circle, filePath: testCodePath });
    const postView = await submitPost({ page: adminPage, dialog, circle });

    await expect(postView.getByText(CODE_NAME, { exact: true })).toBeVisible();
    await expect(postView.getByText(/^· \d/)).toBeVisible();
    await expect(postView.getByRole("button", { name: "Copy code" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(postView.locator("pre")).toContainText("export interface Attachment {");
    await awaitServerMutations(adminPage);
  });

  test("an MP3 posts as an inline audio player", async ({ adminPage, circle }) => {
    const dialog = await composeWithAttachment({
      page: adminPage,
      circle,
      filePath: testAudioPath,
    });
    const postView = await submitPost({ page: adminPage, dialog, circle });

    await expect(postView.getByText(AUDIO_NAME, { exact: true })).toBeVisible();
    await expect(postView.locator("audio")).toHaveCount(1);
    await expect(
      postView.getByRole("button", { name: `Play ${AUDIO_NAME}`, exact: true }),
    ).toBeVisible();
    await awaitServerMutations(adminPage);
  });
});
