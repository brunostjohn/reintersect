import type { BrowserContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  createTestUser,
  createTestUserWithoutWorkspace,
  createTestWorkspace,
  getTestReferralCode,
  redeemTestInviteCode,
  shortId,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { test as base } from "$e2e/fixtures/users";

interface ReferringMember {
  code: string;
  context: BrowserContext;
  page: Page;
}

const test = base.extend<{ referringMember: ReferringMember }>({
  referringMember: async ({ browser, playwright }, use) => {
    const owner = await createTestUserWithoutWorkspace();
    const ownerSession = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: owner.email,
    });
    const workspace = await createTestWorkspace({
      name: `E2E Referrals ${shortId()}`,
      provisioning: { session: ownerSession, type: "better-auth" },
    });
    const member = await createTestUser({ organizationId: workspace.id });
    const memberSession = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: member.email,
      expectedOrganizationId: workspace.id,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: memberSession.storageState,
    });
    const page = await context.newPage();

    try {
      await use({ code: await getTestReferralCode(workspace.id), context, page });
    } finally {
      await context.close();
      await signOutAuthenticatedSession(memberSession.requestContext);
      await signOutAuthenticatedSession(ownerSession.requestContext);
      await workspace.deleteWorkspace();
      await member.deleteUser();
      await owner.deleteUser();
    }
  },
});

const SYNC_TIMEOUT = { timeout: 30_000 };

const outsideEmail = () => `outsider-${shortId()}@${shortId()}.test`;

test.describe("workspace referrals settings", () => {
  test.describe("copying the link", () => {
    test.skip(
      ({ browserName }) => browserName !== "chromium",
      "Clipboard API is only supported in Chromium",
    );

    test("a member opens the referral link from the account menu and copies it", async ({
      referringMember: { code, context, page },
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);

      await page.goto("/", { waitUntil: "load" });
      await waitForCircleSidebar(page);
      await page.locator('[data-sidebar="footer"] button[aria-haspopup="menu"]').click();
      await page.getByRole("menuitem", { name: "Invite another team" }).click();
      await expect(page.getByRole("menu")).toBeHidden();

      await expect(page).toHaveURL("/settings/workspace/referrals");
      await expect(
        page.getByRole("heading", { level: 1, name: "Invite another team" }),
      ).toBeVisible();
      await expect(page.getByText(`/auth?code=${code}`)).toBeVisible(SYNC_TIMEOUT);
      await expect(page.getByText("3 of 3 left")).toBeVisible();

      await page.getByRole("button", { name: "Copy link" }).click();
      await expect(page.getByText("Copied", { exact: true })).toBeAttached();

      const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
      expect(copied.pathname).toBe("/auth");
      expect(copied.searchParams.get("code")).toBe(code);
    });
  });

  test("the uses left drop when another team redeems the link", async ({
    referringMember: { code, page },
  }) => {
    await page.goto("/settings/workspace/referrals", { waitUntil: "load" });
    await expect(page.getByText("3 of 3 left")).toBeVisible(SYNC_TIMEOUT);

    await redeemTestInviteCode({ code, email: outsideEmail() });

    await expect(page.getByText("2 of 3 left")).toBeVisible(SYNC_TIMEOUT);
  });
});
