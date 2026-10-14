import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createTestUserWithoutWorkspace,
  createTestWorkspace,
  makeComment,
  makePostThroughUI,
  shortId,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { chatComposer, composerTextbox, sendChatMessage } from "$e2e/fixtures/circleChat";
import { switchOffCircleChat } from "$e2e/fixtures/circleChatSwitch";
import { test as base } from "$e2e/fixtures/users";

const GENERAL_CIRCLE_SLUG = "general";

interface SetupOwner {
  page: Page;
}

const homeSetup = (page: Page) => page.getByTestId("homeSetup");

const sidebarSetup = (page: Page) => page.getByTestId("setupChecklist");

const setupItem = (scope: Locator, id: string) => scope.locator(`[data-setup-item="${id}"]`);

const openSetupItem = (scope: Locator, id: string) =>
  scope.locator(`[data-setup-item="${id}"]:visible`);

const skipSetupItem = (scope: Locator, id: string) =>
  scope.locator(`[data-setup-skip="${id}"]:visible`);

const profileMenu = (page: Page) => page.getByRole("menu");

const showSetupItem = (page: Page) => page.getByRole("menuitem", { name: "Show setup" });

const openProfileMenu = async (page: Page) => {
  await page.locator('[data-sidebar="footer"] button[aria-haspopup="menu"]').click();
  await expect(profileMenu(page)).toBeVisible();
};

interface SetupProgressFixtures {
  legacyCircles: boolean;
  owner: SetupOwner;
}

const test = base.extend<SetupProgressFixtures>({
  legacyCircles: [false, { option: true }],
  owner: async ({ browser, legacyCircles, playwright }, use) => {
    const user = await createTestUserWithoutWorkspace();
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: user.email,
    });
    const workspace = await createTestWorkspace({
      name: `E2E Progress ${shortId()}`,
      provisioning: { session, type: "better-auth" },
    });
    const storageState = await session.requestContext.storageState();
    const context = legacyCircles
      ? await (await switchOffCircleChat(workspace.id)).newContext(browser, { storageState })
      : await browser.newContext({ ...DESKTOP_CONTEXT_OPTIONS, storageState });
    const page = await context.newPage();

    try {
      await use({ page });
    } finally {
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await workspace.deleteWorkspace();
      await user.deleteUser();
    }
  },
});

test.describe("setup progress", () => {
  test.describe("with circle chat off", () => {
    test.use({ legacyCircles: true });

    test("posting and replying in General completes the first-post step", async ({ owner }) => {
      const { page } = owner;

      await page.goto("/", { waitUntil: "load" });

      const setup = homeSetup(page);
      await expect(setup).toBeVisible({ timeout: 30_000 });
      await expect(openSetupItem(setup, "first-post")).toBeVisible();
      await expect(setup).toContainText("0 of 7");

      const { deletePost } = await makePostThroughUI({
        circle: GENERAL_CIRCLE_SLUG,
        page,
        postContent: "Saying hello where the whole team can see it.",
        postTitle: `Setup progress ${shortId()}`,
      });

      try {
        await makeComment({ page, content: `Hello from setup ${shortId()}` });
        await awaitServerMutations(page);
        await page.goto("/", { waitUntil: "load" });

        await expect(setup).toBeVisible({ timeout: 30_000 });
        await expect(setupItem(setup, "first-post")).toHaveCount(0, { timeout: 30_000 });
        await expect(openSetupItem(setup, "invite")).toBeVisible();
        await expect(setup).toContainText("1 of 7");
      } finally {
        await deletePost();
      }
    });
  });

  test("Say hi opens General's chat with the composer focused and a message ticks it", async ({
    owner,
  }) => {
    const { page } = owner;

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(setup).toContainText("0 of 7");

    await openSetupItem(setup, "first-post").click();
    await expect(page).toHaveURL(new RegExp(`/circles/${GENERAL_CIRCLE_SLUG}$`));

    const composer = chatComposer(page);
    await expect(composerTextbox(composer)).toBeFocused({ timeout: 30_000 });

    await sendChatMessage({ composer, text: `Hi everyone ${shortId()}` });
    await awaitServerMutations(page);
    await page.goto("/", { waitUntil: "load" });

    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(setupItem(setup, "first-post")).toHaveCount(0, { timeout: 30_000 });
    await expect(setup).toContainText("1 of 7");
  });

  test("skipping a step removes it and shrinks the total", async ({ owner }) => {
    const { page } = owner;

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(openSetupItem(setup, "connectors")).toBeVisible();
    await expect(setup).toContainText("0 of 7");

    await skipSetupItem(setup, "connectors").click();

    await expect(setupItem(setup, "connectors")).toHaveCount(0, { timeout: 30_000 });
    await expect(setup).toContainText("0 of 6");
    await awaitServerMutations(page);

    await page.reload({ waitUntil: "load" });

    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(setupItem(setup, "connectors")).toHaveCount(0);
    await expect(setup).toContainText("0 of 6");
  });

  test("hiding setup on home persists and also hides the sidebar nudge", async ({ owner }) => {
    const { page } = owner;

    await page.goto(`/circles/${GENERAL_CIRCLE_SLUG}`, { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(sidebarSetup(page)).toBeVisible({ timeout: 30_000 });

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });

    await setup.getByRole("button", { name: "Hide setup" }).click();
    await expect(setup).toBeHidden();
    await awaitServerMutations(page);

    await page.goto(`/circles/${GENERAL_CIRCLE_SLUG}`, { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(sidebarSetup(page)).toHaveCount(0);

    await page.reload({ waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(sidebarSetup(page)).toHaveCount(0);

    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(homeSetup(page)).toHaveCount(0);
  });

  test("hidden setup can be shown again from the profile menu", async ({ owner }) => {
    const { page } = owner;

    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });

    await openProfileMenu(page);
    await expect(showSetupItem(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(profileMenu(page)).toBeHidden();

    await setup.getByRole("button", { name: "Hide setup" }).click();
    await expect(setup).toBeHidden();
    await awaitServerMutations(page);

    await openProfileMenu(page);
    await showSetupItem(page).click();

    await expect(homeSetup(page)).toBeVisible({ timeout: 30_000 });
  });
});
