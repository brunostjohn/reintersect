import { expect } from "@playwright/test";
import {
  isolatedTest as base,
  createCircle,
  createCommentThread,
  createPost,
  type TestPost,
  updateTestPostContent,
} from "$e2e/fixtures";

const IMAGE_ORIGIN = "https://image-gallery.test";

const imageNode = (alt: string) => ({
  type: "image",
  attrs: {
    id: "repeated-image-id",
    src: `${IMAGE_ORIGIN}/fixture.svg`,
    alt,
    width: 1600,
    height: 1200,
  },
});

const test = base.extend<{ galleryPost: TestPost }>({
  storageState: async ({ workspaceActors }, use) => {
    await use(workspaceActors.adminStorageState);
  },
  galleryPost: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const post = await createPost({
      circle,
      authorMemberId: workspaceActors.admin.memberId,
      title: "Image gallery test",
      contentJson: {
        type: "doc",
        content: [imageNode("First image"), imageNode("Second image"), imageNode("Third image")],
      },
    });
    await createCommentThread({
      post,
      authorMemberId: workspaceActors.admin.memberId,
      rootContentJson: { type: "doc", content: [imageNode("Reply image")] },
    });

    try {
      await use(post);
    } finally {
      await circle.deleteCircle();
    }
  },
});

test.beforeEach(async ({ page }) => {
  await page.route(`${IMAGE_ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#64748b"/><path d="M0 0L1600 1200M1600 0L0 1200" stroke="#f8fafc" stroke-width="24"/></svg>',
    }),
  );
});

for (const theme of ["light", "dark"] as const) {
  test(`keyboard gallery navigation and focus restoration in ${theme} mode`, async ({
    page,
    galleryPost,
  }) => {
    await page.addInitScript((mode) => {
      localStorage.setItem("mode-watcher-mode", mode);
    }, theme);
    await galleryPost.navigateTo({ page });

    const opener = page.getByRole("button", { name: "View image: First image", exact: true });
    await opener.focus();
    await opener.press("Enter");

    const viewer = page.getByRole("dialog", { name: "Image viewer" });
    const counter = viewer.locator(".pswp__counter");
    await expect(viewer).toBeVisible();
    await expect(counter).toHaveText("1 / 3");
    await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
    await expect(viewer.getByRole("dialog")).toHaveCount(0);
    await expect(viewer.locator(".pswp__bg")).toHaveCSS(
      "background-color",
      theme === "light" ? "rgb(255, 255, 255)" : "rgb(9, 9, 11)",
    );
    await page.keyboard.press("Tab");
    await expect(viewer.getByRole("button", { name: "Zoom", exact: true })).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("2 / 3");
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("3 / 3");
    await expect(
      viewer.getByRole("button", { name: "Next", exact: true, includeHidden: true }),
    ).toBeEnabled();
    await viewer.getByRole("button", { name: "Next", exact: true }).click();
    await expect(counter).toHaveText("1 / 3");
    await viewer.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(counter).toHaveText("3 / 3");
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("1 / 3");
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveText("3 / 3");
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveText("2 / 3");
    const thumbnails = viewer.getByRole("navigation", { name: "Image thumbnails" });
    await expect(thumbnails).toBeVisible();
    const thirdThumbnail = thumbnails.getByRole("button", { name: "View image 3: Third image" });
    await thirdThumbnail.click();
    await expect(counter).toHaveText("3 / 3");
    await expect(thirdThumbnail).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveText("2 / 3");
    await page.keyboard.press("Escape");

    await expect(viewer).toBeHidden();
    await expect(opener).toBeFocused();
    await expect
      .poll(() => opener.evaluate((element) => element.matches(":focus-visible")))
      .toBe(true);
    await expect(opener).toHaveCSS("outline-style", "solid");

    await page.getByRole("img", { name: "Reply image", exact: true }).hover();
    await page.getByRole("button", { name: "View image: Reply image", exact: true }).click();
    await expect(viewer).toBeVisible();
    await expect(viewer.getByText("Image 1 of 1", { exact: true })).toBeAttached();
    await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
    await expect(viewer.getByRole("button", { name: "Next", exact: true })).toBeHidden();
    await viewer.getByRole("button", { name: "Close", exact: true }).click();
    await expect(viewer).toBeHidden();
  });
}

test("desktop click zoom, dragging, and pointer close preserve unobtrusive focus", async ({
  page,
  galleryPost,
}) => {
  await galleryPost.navigateTo({ page });
  const opener = page.getByRole("button", { name: "View image: First image", exact: true });
  await opener.click();

  const viewer = page.getByRole("dialog", { name: "Image viewer" });
  const gallery = viewer.locator(".image-gallery");
  const activeImage = viewer.locator('.pswp__item[aria-hidden="false"] .pswp__img').last();
  const zoomWrap = viewer.locator('.pswp__item[aria-hidden="false"] .pswp__zoom-wrap');
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await activeImage.click();
  await expect(gallery).toHaveClass(/pswp--zoomed-in/);

  const beforePan = await zoomWrap.evaluate((element) => getComputedStyle(element).transform);
  const bounds = await viewer.boundingBox();
  if (!bounds) throw new Error("Image viewer has no layout bounds");

  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 100, y + 80, { steps: 8 });
  await page.mouse.up();
  await expect(zoomWrap).not.toHaveCSS("transform", beforePan);
  await viewer.getByRole("button", { name: "Close", exact: true }).click();

  await expect(viewer).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveCSS("outline-style", "none");
  await expect(opener).toHaveCSS("box-shadow", "none");

  await opener.click();
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await expect(opener).toHaveCSS("outline-style", "solid");

  await opener.press("Enter");
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await viewer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveCSS("outline-style", "none");
});

test("edit-mode image action opens the complete editor gallery", async ({ page, galleryPost }) => {
  await galleryPost.navigateTo({ page });
  await page
    .getByRole("article", { name: "Original post", exact: true })
    .getByRole("button", { name: "More options", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Edit", exact: true }).click();

  const editor = page.locator("svelte=EditPostEditor").first();
  await expect(editor).toBeVisible();
  const action = editor.getByRole("button", { name: "View image", exact: true }).first();
  await action.focus();
  await expect(action).toBeVisible();
  await action.press("Enter");

  const viewer = page.getByRole("dialog", { name: "Image viewer" });
  await expect(viewer).toBeVisible();
  await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 3");
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(action).toBeFocused();

  const firstImage = editor.getByRole("img", { name: "First image", exact: true });
  await firstImage.click();
  await expect(viewer).toBeHidden();
  await firstImage.click();
  await expect(viewer).toBeVisible();
  await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 3");
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await page.keyboard.press("Backspace");
  await expect(firstImage).toHaveCount(0);
  await action.focus();
  await action.press("Enter");
  await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 2");
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
});

test("removes deleted images from an open viewer and closes when none remain", async ({
  page,
  galleryPost,
}) => {
  await galleryPost.navigateTo({ page });
  await page.getByRole("button", { name: "View image: Third image", exact: true }).click();

  const viewer = page.getByRole("dialog", { name: "Image viewer" });
  await expect(viewer.locator(".pswp__counter")).toHaveText("3 / 3");
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await updateTestPostContent({
    post: galleryPost,
    content: { type: "doc", content: [imageNode("First image"), imageNode("Second image")] },
  });
  await expect(viewer.locator(".pswp__counter")).toHaveText("2 / 2");
  await expect(viewer.getByText("Image 2 of 2", { exact: true })).toBeAttached();
  await page.keyboard.press("ArrowRight");
  await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 2");
  await page.keyboard.press("ArrowLeft");
  await expect(viewer.locator(".pswp__counter")).toHaveText("2 / 2");

  await updateTestPostContent({
    post: galleryPost,
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
  await expect(viewer).toBeHidden();
});

test("keeps a long thumbnail rail mounted and can jump to its last image", async ({
  page,
  galleryPost,
}) => {
  await updateTestPostContent({
    post: galleryPost,
    content: {
      type: "doc",
      content: Array.from({ length: 30 }, (_, index) => imageNode(`Gallery image ${index + 1}`)),
    },
  });
  await galleryPost.navigateTo({ page });
  await page.getByRole("button", { name: "View image: Gallery image 1", exact: true }).click();

  const viewer = page.getByRole("dialog", { name: "Image viewer" });
  const rail = viewer.getByRole("navigation", { name: "Image thumbnails" });
  await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();
  await expect(rail.getByRole("button")).toHaveCount(30);
  const first = rail.getByRole("button", { name: "View image 1: Gallery image 1", exact: true });
  const last = rail.getByRole("button", { name: "View image 30: Gallery image 30", exact: true });
  await expect(first.locator(`img[src="${IMAGE_ORIGIN}/fixture.svg"]`)).toBeVisible();
  await expect(last.locator(`img[src="${IMAGE_ORIGIN}/fixture.svg"]`)).toHaveCount(1);

  await last.scrollIntoViewIfNeeded();
  await expect(last.locator(`img[src="${IMAGE_ORIGIN}/fixture.svg"]`)).toBeVisible();
  await last.click();
  await expect(viewer.locator(".pswp__counter")).toHaveText("30 / 30");
  await expect(last).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(viewer.locator(".pswp__counter")).toHaveText("29 / 30");
});

test.describe("touch image gallery", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test.skip(({ browserName }) => browserName !== "chromium", "CDP touch gestures require Chromium");

  test("pinches an opened image and swipes between post images", async ({ page, galleryPost }) => {
    await galleryPost.navigateTo({ page });
    await page.getByRole("button", { name: "View image: First image", exact: true }).tap();

    const viewer = page.getByRole("dialog", { name: "Image viewer" });
    const gallery = viewer.locator(".image-gallery");
    await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 3");
    await expect(viewer.getByText("Opening image…", { exact: true })).toBeHidden();

    const session = await page.context().newCDPSession(page);
    await session.send("Input.synthesizePinchGesture", {
      x: 195,
      y: 390,
      scaleFactor: 2,
      relativeSpeed: 800,
      gestureSourceType: "touch",
    });
    await expect(gallery).toHaveClass(/pswp--zoomed-in/);
    await viewer.getByRole("button", { name: "Zoom", exact: true }).tap();
    await expect(gallery).not.toHaveClass(/pswp--zoomed-in/);

    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 310, y: 390 }],
    });
    for (const x of [260, 210, 160, 110, 60, 20]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: 390 }],
      });
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(viewer.locator(".pswp__counter")).toHaveText("2 / 3");
    await viewer.getByRole("button", { name: "View image 3: Third image" }).tap();
    await expect(viewer.locator(".pswp__counter")).toHaveText("3 / 3");
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 310, y: 390 }],
    });
    for (const x of [260, 210, 160, 110, 60, 20]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: 390 }],
      });
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
    }
    await expect(viewer.getByRole("button", { name: "View image 1: First image" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(viewer.locator(".pswp__counter")).toHaveText("1 / 3");
    await viewer.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(viewer).toBeHidden();
    await session.detach();
  });
});
