import type { Browser, BrowserContext, Page } from "@playwright/test";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { createTestUser } from "$e2e/fixtures/db";
import { test as base } from "$e2e/fixtures/extendedTest";
import { settlePendingServerMutations } from "$e2e/fixtures/serverMutations";
import { createWorkspaceActors, type WorkspaceActors } from "$e2e/fixtures/workspaceActors";

export const signInThroughUI = async (context: BrowserContext, email: string): Promise<Page> => {
  const page = await context.newPage();

  await page.goto("/auth");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  await page.waitForURL("/auth/otp");
  await page.locator("[data-pin-input-input]").fill("111111");

  await page.waitForURL("/");

  return page;
};

export const loginAs = async (browser: Browser, email: string): Promise<Page> =>
  signInThroughUI(await browser.newContext(DESKTOP_CONTEXT_OPTIONS), email);

interface TestUser {
  email: string;
  firstName: string;
  lastName: string;
  memberId: string;
}

interface TestFixtures {
  adminContext: BrowserContext;
  adminPage: Page;
  userContext: BrowserContext;
  userPage: Page;
  testUser: TestUser;
  testUserContext: BrowserContext;
  testUserPage: Page;
}

interface WorkerFixtures {
  workspaceActors: WorkspaceActors;
}

type SeededFixtures = TestFixtures;

const openHomePage = async (context: BrowserContext) => {
  const page = await context.newPage();
  await page.goto("/", { waitUntil: "load" });
  await waitForCircleSidebar(page);
  return page;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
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
    const page = await openHomePage(adminContext);
    await use(page);
    await page.close();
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
    const page = await openHomePage(userContext);
    await use(page);
    await page.close();
  },
  testUser: async ({ workspaceActors }, use) => {
    const user = await createTestUser({ organizationId: workspaceActors.workspace.id });
    await use(user);
    await user.deleteUser();
  },
  testUserContext: async ({ browser, playwright, testUser }, use) => {
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: testUser.email,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: session.storageState,
    });
    await use(context);
    await context.close();
    await signOutAuthenticatedSession(session.requestContext);
  },
  testUserPage: async ({ testUserContext }, use) => {
    const page = await openHomePage(testUserContext);
    await use(page);
    await page.close();
  },
});

export const isolatedTest = test.extend<{
  adminHomePage: Page;
  userHomePage: Page;
}>({
  adminPage: async ({ adminContext }, use) => {
    const page = await adminContext.newPage();
    await use(page);
    await settlePendingServerMutations(page);
    await page.close();
  },
  adminHomePage: async ({ adminPage }, use) => {
    await adminPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(adminPage);
    await use(adminPage);
  },
  userPage: async ({ userContext }, use) => {
    const page = await userContext.newPage();
    await use(page);
    await settlePendingServerMutations(page);
    await page.close();
  },
  userHomePage: async ({ userPage }, use) => {
    await userPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(userPage);
    await use(userPage);
  },
  testUserPage: async ({ testUserContext }, use) => {
    const page = await testUserContext.newPage();
    await use(page);
    await settlePendingServerMutations(page);
    await page.close();
  },
});

export const seededTest = base.extend<SeededFixtures>({
  adminContext: async ({ browser }, use) => {
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: "e2e/.auth/admin.json",
    });
    await use(context);
    await context.close();
  },
  adminPage: async ({ adminContext }, use) => {
    const page = await openHomePage(adminContext);
    await use(page);
    await page.close();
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
    const page = await openHomePage(userContext);
    await use(page);
    await page.close();
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture with no dependencies
  testUser: async ({}, use) => {
    const user = await createTestUser();
    await use(user);
    await user.deleteUser();
  },
  testUserContext: async ({ browser, playwright, testUser }, use) => {
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: testUser.email,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: session.storageState,
    });
    await use(context);
    await context.close();
    await signOutAuthenticatedSession(session.requestContext);
  },
  testUserPage: async ({ testUserContext }, use) => {
    const page = await openHomePage(testUserContext);
    await use(page);
    await page.close();
  },
});
