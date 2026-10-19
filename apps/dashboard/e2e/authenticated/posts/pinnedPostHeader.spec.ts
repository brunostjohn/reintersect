import { expect } from "@playwright/test";
import {
  createCircle,
  createCommentThread,
  createPost,
  isolatedTest,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const test = isolatedTest.extend<{ circle: TestCircle; post: TestPost }>({
  storageState: async ({ workspaceActors }, use) => {
    await use(workspaceActors.adminStorageState);
  },
  circle: async ({ workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    try {
      await use(circle);
    } finally {
      await circle.deleteCircle();
    }
  },
  post: async ({ circle, workspaceActors }, use) => {
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
      title: "Planning the next release together",
      contentJson: {
        type: "doc",
        content: Array.from({ length: 16 }, (_, index) => ({
          type: "paragraph",
          content: [
            {
              type: "text",
              text: `Release consideration ${index + 1}. We are reviewing the rollout plan, collecting feedback from the team, and checking that each part of the release is ready before choosing our next step.`,
            },
          ],
        })),
      },
    });

    await createCommentThread({
      authorMemberId: workspaceActors.admin.memberId,
      post,
      rootContent: "The rollout plan is ready for review.",
      subreplyContent: "I have checked the release checklist.",
    });
    await use(post);
  },
});

test.use(DESKTOP_CONTEXT_OPTIONS);

test("resolve notes survive a narrow pane and are shared by both post menus", async ({
  page,
  post,
}) => {
  await post.navigateTo({ page });
  await expect(
    page.getByText("The rollout plan is ready for review.", { exact: true }),
  ).toBeVisible();

  const header = page.getByTestId("post-floating-header");
  const scrollRoot = page.locator("#main-content");
  await scrollRoot.hover();
  await page.mouse.wheel(0, 700);
  await header.getByRole("button", { name: "Resolve this conversation", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Resolve this conversation", exact: true });
  const note = "Keep the staged rollout constraint in the decision.";
  const editor = dialog.getByRole("textbox");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Optional instructions", exact: true }).click();
  await editor.fill(note);
  await page.setViewportSize({ width: 620, height: 900 });
  await expect(header).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(editor).toHaveText(note);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.setViewportSize({ width: 1440, height: 900 });
  await header.getByRole("button", { name: "More options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Resolve conversation", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(editor).toHaveText(note);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toBeHidden();

  await header.getByRole("button", { name: / — Back to top$/ }).click();
  await expect(page.getByTestId("postTitle")).toBeInViewport();
  await expect(header).toHaveAttribute("inert", "");
  await page
    .getByRole("article", { name: "Original post", exact: true })
    .getByRole("button", { name: "More options", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Resolve conversation", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(editor).toHaveText(note);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("reduced motion reveals and removes the floating header without motion", async ({
  page,
  post,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await post.navigateTo({ page });
  await expect(
    page.getByText("The rollout plan is ready for review.", { exact: true }),
  ).toBeVisible();

  const header = page.getByTestId("post-floating-header");
  await expect(header.locator("button")).toHaveCount(0);
  await page.locator("#main-content").hover();
  await page.mouse.wheel(0, 700);
  const backToTop = header.getByRole("button", { name: / — Back to top$/ });
  await expect(backToTop).toHaveCSS("opacity", "1");
  expect(
    await backToTop.evaluate(
      (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
    ),
  ).toBe(0);
  expect(
    await header.evaluate(
      (element) =>
        element
          .getAnimations({ subtree: true })
          .filter((animation) => animation.playState === "running").length,
    ),
  ).toBe(0);

  await backToTop.click();
  await expect(page.getByTestId("postTitle")).toBeInViewport();
  await expect(header.locator("button")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`pinned post header returns to the title and stays inert in narrow panes in ${theme} mode`, async ({
    page,
    post,
  }, testInfo) => {
    await page.addInitScript((mode) => {
      localStorage.setItem("mode-watcher-mode", mode);
    }, theme);
    await post.navigateTo({ page });
    await expect(
      page.getByText("The rollout plan is ready for review.", { exact: true }),
    ).toBeVisible();

    const header = page.getByTestId("post-floating-header");
    const backToTop = header.locator('button[title$=" — Back to top"]');
    const moreOptions = header.getByRole("button", { name: "More options", exact: true });
    const title = page.getByTestId("postTitle");
    const scrollRoot = page.locator("#main-content");
    await expect(title).toBeInViewport();
    await expect(header).toHaveAttribute("inert", "");
    await expect(header).toHaveCSS("opacity", "1");
    await expect(header.locator("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: / — Back to top$/ })).toHaveCount(0);

    await header.evaluate((element) => {
      const { animate } = Element.prototype;
      const captured = new Set<Element>();
      Element.prototype.animate = function pauseHeaderReveal(keyframes, options) {
        const animation = animate.call(this, keyframes, options);
        if (element.contains(this) && Number(animation.effect?.getTiming().duration) > 0) {
          animation.pause();
          animation.currentTime = 100;
          captured.add(this);
          if (captured.size === 2) Element.prototype.animate = animate;
        }
        return animation;
      };
    });
    await scrollRoot.hover();
    await page.mouse.wheel(0, 700);
    await expect(title).not.toBeInViewport();
    await expect(header).not.toHaveAttribute("inert", "");
    await expect(header).toHaveCSS("opacity", "1");
    await expect
      .poll(() =>
        header.evaluate(
          (element) =>
            element
              .getAnimations({ subtree: true })
              .filter((animation) => animation.playState === "paused").length,
        ),
      )
      .toBe(2);
    const reveal = await backToTop.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        opacity: Number(style.opacity),
        translateY: new DOMMatrixReadOnly(style.transform).m42,
      };
    });
    expect(reveal.opacity).toBeGreaterThan(0);
    expect(reveal.opacity).toBeLessThan(1);
    expect(reveal.translateY).toBeGreaterThan(-8);
    expect(reveal.translateY).toBeLessThan(0);
    const midpointPath = testInfo.outputPath(`pinned-post-header-${theme}-midpoint.png`);
    await page.screenshot({ path: midpointPath });
    await testInfo.attach(`pinned-post-header-${theme}-midpoint`, {
      path: midpointPath,
      contentType: "image/png",
    });
    await header.evaluate((element) => {
      for (const animation of element.getAnimations({ subtree: true })) animation.finish();
    });
    await expect(backToTop).toHaveCSS("opacity", "1");
    await expect(header.getByRole("button", { name: / — Back to top$/ })).toBeVisible();
    await expect(header).toContainText(post.title);
    const titleBounds = await backToTop.boundingBox();
    const actionLayout = await moreOptions.evaluate((element) => {
      const group = element.parentElement;
      if (group === null) throw new Error("Floating post action group is missing");

      const style = getComputedStyle(group);
      return {
        height: group.getBoundingClientRect().height,
        padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      };
    });
    expect(titleBounds?.height).toBe(actionLayout.height);
    expect(new Set(actionLayout.padding).size).toBe(1);
    const screenshotPath = testInfo.outputPath(`pinned-post-header-${theme}.png`);
    await page.screenshot({ path: screenshotPath });
    await testInfo.attach(`pinned-post-header-${theme}`, {
      path: screenshotPath,
      contentType: "image/png",
    });

    const actionsBefore = await moreOptions.evaluate((element) =>
      element.parentElement?.getBoundingClientRect().toJSON(),
    );
    await moreOptions.click();
    await expect(page.getByRole("menuitem", { name: "Edit", exact: true })).toBeVisible();
    await expect
      .poll(async () => {
        const menu = await page.getByRole("menu").boundingBox();
        const trigger = await moreOptions.boundingBox();
        const viewportRight = await scrollRoot.evaluate(
          (element) => element.getBoundingClientRect().left + element.clientWidth,
        );

        if (!(menu && trigger)) return Number.POSITIVE_INFINITY;

        return menu.x + menu.width - Math.min(trigger.x + trigger.width, viewportRight);
      })
      .toBeLessThanOrEqual(1);
    await expect(moreOptions).toHaveCount(1);
    await expect(backToTop).toHaveCount(1);
    await expect
      .poll(() =>
        moreOptions.evaluate((element) => element.parentElement?.getBoundingClientRect().toJSON()),
      )
      .toEqual(actionsBefore);
    const menuPath = testInfo.outputPath(`pinned-post-header-${theme}-menu.png`);
    await page.screenshot({ path: menuPath, animations: "disabled" });
    await testInfo.attach(`pinned-post-header-${theme}-menu`, {
      path: menuPath,
      contentType: "image/png",
    });
    await page.keyboard.press("Escape");

    for (const width of [1920, 1000]) {
      await page.setViewportSize({ width, height: 900 });
      await scrollRoot.hover();
      await page.mouse.wheel(0, -140);

      const replyCard = page.locator("[data-permalink-ring]").filter({
        hasText: "The rollout plan is ready for review.",
      });
      await expect(backToTop).toHaveCSS("opacity", "1");
      await expect
        .poll(async () => {
          const card = await replyCard.boundingBox();
          const titlePill = await backToTop.boundingBox();
          const actions = await moreOptions.evaluate((element) =>
            element.parentElement?.getBoundingClientRect().toJSON(),
          );
          if (!(card && titlePill && actions)) return null;

          return {
            left: Math.abs(Math.round(titlePill.x - card.x)),
            right: Math.abs(Math.round(card.x + card.width - actions.right)),
          };
        })
        .toEqual({ left: 0, right: 0 });

      const responsivePath = testInfo.outputPath(`pinned-post-header-${theme}-${width}.png`);
      await page.screenshot({ path: responsivePath, animations: "disabled" });
      await testInfo.attach(`pinned-post-header-${theme}-${width}`, {
        path: responsivePath,
        contentType: "image/png",
      });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await header.getByRole("button", { name: / — Back to top$/ }).click();
    await expect(title).toBeInViewport();
    await expect(header).toHaveAttribute("inert", "");
    await expect(header.locator("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: / — Back to top$/ })).toHaveCount(0);

    await page.setViewportSize({ width: 620, height: 900 });
    await scrollRoot.hover();
    await page.mouse.wheel(0, 700);
    await expect(title).not.toBeInViewport();
    await expect(header).toHaveCount(0);
    await expect(page.getByRole("button", { name: / — Back to top$/ })).toHaveCount(0);
  });
}
