import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  claimTestWorkspaceDomain,
  createTestInvite,
  createTestUser,
  createTestUserWithoutWorkspace,
  createTestWorkspace,
  shortId,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS, PHONE_VIEWPORT } from "$e2e/fixtures/browserContext";
import { test as base } from "$e2e/fixtures/users";

const OPEN_CHIP_ORDER = [
  "invite",
  "domain",
  "first-post",
  "decision",
  "plan",
  "integrations",
  "connectors",
];

const SIDEBAR_ROW_ORDER = ["plan", "invite", "integrations"];

const INVITES_PENDING_NOTE = "Invites sent. Waiting for the first person to join.";

interface SoloOwner {
  page: Page;
  userId: string;
  workspaceId: string;
  workspaceName: string;
}

const homeSetup = (page: Page) => page.getByTestId("homeSetup");

const sidebarSetup = (page: Page) => page.getByTestId("setupChecklist");

const openChip = (scope: Locator, id: string) => scope.locator(`[data-setup-item="${id}"]:visible`);

const openChipIds = (scope: Locator) =>
  scope
    .locator("[data-setup-item]:visible")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-setup-item")));

const partHeading = (scope: Locator, name: string) =>
  scope.getByRole("heading", { level: 3, name, exact: true });

const partOnLine = (scope: Locator, text: string) =>
  scope.getByText(text, { exact: true }).filter({ visible: true });

const partToggle = (scope: Locator, name: string) =>
  scope.getByRole("button", { name: new RegExp(`^${name}\\b`) });

const test = base.extend<{ owner: SoloOwner }>({
  owner: async ({ browser, playwright }, use) => {
    const user = await createTestUserWithoutWorkspace();
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: user.email,
    });
    const workspace = await createTestWorkspace({
      name: `E2E Setup ${shortId()}`,
      provisioning: { session, type: "better-auth" },
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: await session.requestContext.storageState(),
    });
    const page = await context.newPage();

    try {
      await use({
        page,
        userId: user.userId,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
      });
    } finally {
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await workspace.deleteWorkspace();
      await user.deleteUser();
    }
  },
});

test.describe("home setup and the sidebar nudge", () => {
  test("a fresh owner sees every part open with its remaining steps", async ({ owner }) => {
    const { page } = owner;

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('section[aria-labelledby="home-setup-title"]')).toBeVisible();
    await expect(
      setup.getByRole("heading", { level: 2, name: `Set up ${owner.workspaceName}` }),
    ).toBeVisible();
    await expect(setup).toContainText("0 of 7");

    await expect(partHeading(setup, "Talk")).toBeVisible();
    await expect(partHeading(setup, "Decide")).toBeVisible();
    await expect(partHeading(setup, "Act")).toBeVisible();

    await expect(partOnLine(setup, "People have joined.")).toBeHidden();
    await expect(partOnLine(setup, "Decisions are being kept.")).toBeHidden();
    await expect(partOnLine(setup, "Ready to hand work over.")).toBeHidden();

    await expect.poll(() => openChipIds(setup)).toEqual(OPEN_CHIP_ORDER);

    const firstPost = openChip(setup, "first-post");
    await expect(firstPost).toContainText("Create a conversation in");
    await expect(firstPost.locator('span[aria-hidden="true"]')).toHaveText(/💬/);
    await expect(firstPost).toContainText("General");
    await expect(firstPost).toHaveAttribute("href", "/circles/general");

    await expect(sidebarSetup(page)).toBeHidden();
  });

  test("the sidebar nudge shows the next steps away from home and hides once dismissed", async ({
    owner,
  }) => {
    const { page } = owner;

    await page.goto("/circles/general", { waitUntil: "load" });
    await waitForCircleSidebar(page);

    const sidebar = sidebarSetup(page);
    await expect(sidebar).toBeVisible({ timeout: 30_000 });
    await expect(sidebar.locator(".setup-label")).toHaveText(`Set up ${owner.workspaceName}`);
    await expect(sidebar.locator("[data-setup-item]")).toHaveCount(3);
    await expect.poll(() => openChipIds(sidebar)).toEqual(SIDEBAR_ROW_ORDER);
    await expect(sidebar.getByRole("link", { name: "See all steps" })).toHaveAttribute("href", "/");

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });
    await setup.getByRole("button", { name: "Hide setup" }).click();
    await expect(setup).toBeHidden();
    await awaitServerMutations(page);

    await page.reload({ waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(homeSetup(page)).toBeHidden();

    await page.goto("/circles/general", { waitUntil: "load" });
    await waitForCircleSidebar(page);
    await expect(sidebarSetup(page)).toBeHidden();
  });

  test("Talk reports pending invites and lights up once the team arrives", async ({ owner }) => {
    const { page } = owner;

    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });
    await expect(openChip(setup, "invite")).toHaveAttribute(
      "title",
      "Bring the people you work with",
    );

    await createTestInvite({
      email: `e2e-setup-${shortId()}@reintersect.com`,
      inviterId: owner.userId,
      organizationId: owner.workspaceId,
    });

    await expect(setup.locator('[data-setup-item="invite"]')).toHaveCount(0, { timeout: 30_000 });
    await expect(partOnLine(setup, INVITES_PENDING_NOTE)).toBeVisible();
    await expect(setup).toContainText("1 of 7");
    await expect(partOnLine(setup, "People have joined.")).toBeHidden();

    const teammate = await createTestUser({ organizationId: owner.workspaceId });

    try {
      await claimTestWorkspaceDomain({
        domain: `${shortId()}.test`,
        orgId: owner.workspaceId,
      });

      await expect(partOnLine(setup, "People have joined.")).toBeVisible({ timeout: 30_000 });
      await expect(partOnLine(setup, INVITES_PENDING_NOTE)).toBeHidden();
      await expect(setup.locator('[data-setup-item="invite"]')).toHaveCount(0);
      await expect(setup.locator('[data-setup-item="domain"]')).toHaveCount(0);
      await expect(setup).toContainText("2 of 7");
    } finally {
      await teammate.deleteUser();
    }
  });

  test("the sidebar progress fills contiguously", async ({ owner }) => {
    const { page } = owner;

    await page.goto("/circles/general", { waitUntil: "load" });
    await waitForCircleSidebar(page);

    const sidebar = sidebarSetup(page);
    await expect(sidebar).toBeVisible({ timeout: 30_000 });

    const progress = sidebar.getByRole("progressbar", { name: "Setup progress" });
    await expect(progress).toHaveAttribute("aria-valuemin", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "7");
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress.locator("div")).toHaveCount(7);
  });

  test("the parts collapse into an accordion on a phone viewport", async ({ owner }) => {
    const { page } = owner;

    await page.setViewportSize(PHONE_VIEWPORT);
    await page.goto("/", { waitUntil: "load" });

    const setup = homeSetup(page);
    await expect(setup).toBeVisible({ timeout: 30_000 });

    const talk = partToggle(setup, "Talk");
    const decide = partToggle(setup, "Decide");
    const act = partToggle(setup, "Act");

    await expect(talk).toHaveAttribute("aria-expanded", "true");
    await expect(decide).toHaveAttribute("aria-expanded", "false");
    await expect(act).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => openChipIds(setup)).toEqual(["invite", "domain"]);

    await decide.click();

    await expect(talk).toHaveAttribute("aria-expanded", "false");
    await expect(decide).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => openChipIds(setup)).toEqual(["first-post", "decision"]);
  });
});
