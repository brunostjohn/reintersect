import { expect } from "@playwright/test";
import {
  isolatedTest as base,
  createCircle,
  createPost,
  type TestCircle,
  type TestPost,
} from "$e2e/fixtures";

const test = base.extend<{ post: TestPost; circle: TestCircle }>({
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
  post: async ({ workspaceActors, circle }, use) => {
    await use(await createPost({ circle, authorMemberId: workspaceActors.admin.memberId }));
  },
});

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("restores ordinary action focus and preserves immediate confirmation focus", async ({
  page,
  post,
}) => {
  await post.navigateTo({ page });
  const trigger = page.getByRole("button", { name: "More options", exact: true });
  await trigger.focus();
  await trigger.press("Enter");
  const actions = page.getByRole("dialog", { name: "Conversation actions", exact: true });
  const copy = actions.getByRole("button", { name: "Copy link", exact: true });
  await copy.focus();
  await copy.press("Enter");
  await expect(actions).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await actions.getByRole("button", { name: "Delete conversation", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Are you absolutely sure?" });
  await expect(confirmation).toBeVisible();
  await expect(actions).toBeHidden();
  await expect
    .poll(() => confirmation.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true);
  await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(confirmation).toBeHidden();
  await trigger.click();
  await expect(actions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(actions).toBeHidden();
  await expect(trigger).toBeFocused();
});

for (const nested of [false, true]) {
  test(`dismisses the ${nested ? "nested" : "root"} drawer by swiping over an action`, async ({
    page,
    post,
    circle,
  }) => {
    if (nested) await circle.navigateTo({ page });
    else await post.navigateTo({ page });
    const trigger = page.getByRole("button", {
      name: nested ? "More circle actions" : "More options",
      exact: true,
    });
    await trigger.click();
    const parent = page.getByRole("dialog", {
      name: nested ? "Circle actions" : "Conversation actions",
      exact: true,
    });
    if (nested) await parent.getByRole("button", { name: "Notifications", exact: true }).click();
    const actions = nested
      ? page.getByRole("dialog", { name: "Notifications", exact: true })
      : parent;
    await expect(actions).toBeVisible();
    const openedAt = Date.now();
    await expect.poll(() => Date.now() - openedAt).toBeGreaterThan(500);
    const copy = nested
      ? actions.getByRole("radio", { name: /^Relevant activity/ })
      : actions.getByRole("button", { name: "Copy link", exact: true });
    const activation = await page.evaluateHandle(() => ({ count: 0 }));
    await copy.evaluate(
      (element, state) => element.addEventListener("click", () => state.count++),
      activation,
    );
    const bounds = await copy.boundingBox();
    expect(bounds).not.toBeNull();
    if (!bounds) throw new Error("Copy action has no bounds");
    const x = bounds.x + bounds.width / 2;
    const y = bounds.y + bounds.height / 2;
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (const fraction of [0.1, 0.25, 0.45, 0.7, 1]) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y + (830 - y) * fraction }],
        });
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(actions).toBeHidden();
      expect(await activation.evaluate((state) => state.count)).toBe(0);
      if (nested) await expect(parent).toBeVisible();
      else {
        await trigger.click();
        await expect(actions).toBeVisible();
      }
    } finally {
      await activation.dispose();
      await session.detach();
    }
  });
}

test.describe("desktop action focus", () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

  test("keeps focus in the editor opened from the menu", async ({ page, post }) => {
    await post.navigateTo({ page });
    await page.getByRole("button", { name: "More options", exact: true }).click();
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    const editor = page.locator("svelte=EditPostEditor").first();
    await expect(editor).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect
      .poll(() => editor.evaluate((element) => element.contains(document.activeElement)))
      .toBe(true);
  });
});
