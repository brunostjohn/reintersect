import type { Browser, BrowserContext, Page } from "@playwright/test";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { createTestUser } from "$e2e/fixtures/db";
import { test as base } from "$e2e/fixtures/extendedTest";
import { createWorkspaceActors, type WorkspaceActors } from "$e2e/fixtures/workspaceActors";

export const loginAs = async (browser: Browser, email: string): Promise<Page> => {
  const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
  const page = await context.newPage();

  await page.goto("/auth");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("111111");
  await page.getByRole("button", { name: "Sign in" }).click();

  await page.waitForURL("/");

  return page;
};

type TestUser = { email: string; firstName: string; lastName: string };

export const test = base.extend<{
  adminContext: BrowserContext;
  adminPage: Page;
  userContext: BrowserContext;
  userPage: Page;
  testUser: TestUser;
  testUserContext: BrowserContext;
  testUserPage: Page;
}>({
  adminContext: async ({ browser }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: "e2e/.auth/admin.json",
    });
    await use(context);
    await context.close();
  },
  adminPage: async ({ adminContext }, use) => {
    const page = await adminContext.newPage();
    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await use(page);
  },
  userContext: async ({ browser }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: "e2e/.auth/user.json",
    });
    await use(context);
    await context.close();
  },
  userPage: async ({ userContext }, use) => {
    const page = await userContext.newPage();
    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await use(page);
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture with no dependencies
  testUser: async ({}, use) => {
    const user = await createTestUser();
    await use(user);
    await user.deleteUser();
  },
  testUserContext: async ({ browser, testUser }, use) => {
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();

    await page.goto("/auth");
    await page.getByLabel("Email").fill(testUser.email);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("/auth/otp");
    await page.locator("[data-pin-input-input]").fill("111111");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("/");

    await use(context);
    await context.close();
  },
  testUserPage: async ({ testUserContext }, use) => {
    const page = await testUserContext.newPage();
    await page.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await use(page);
  },
});

export const isolatedTest = base.extend<
  {
    adminContext: BrowserContext;
    adminHomePage: Page;
    adminPage: Page;
    userContext: BrowserContext;
    userHomePage: Page;
    userPage: Page;
  },
  { workspaceActors: WorkspaceActors }
>({
  workspaceActors: [
    async ({ playwright }, use, workerInfo) => {
      const { actors, cleanup } = await createWorkspaceActors({
        apiRequest: playwright.request,
        workerIndex: workerInfo.workerIndex,
      });
      await use(actors);
      await cleanup();
    },
    { scope: "worker" },
  ],
  adminContext: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    await use(context);
    await context.close();
  },
  adminPage: async ({ adminContext }, use) => {
    const page = await adminContext.newPage();
    await use(page);
    await page.close();
  },
  adminHomePage: async ({ adminPage }, use) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(adminPage);
    await use(adminPage);
  },
  userContext: async ({ browser, workspaceActors }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: workspaceActors.userStorageState,
    });
    await use(context);
    await context.close();
  },
  userPage: async ({ userContext }, use) => {
    const page = await userContext.newPage();
    await use(page);
    await page.close();
  },
  userHomePage: async ({ userPage }, use) => {
    await userPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(userPage);
    await use(userPage);
  },
});
