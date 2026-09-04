import { expect, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  claimTestWorkspaceDomain,
  completeProfileSetup,
  completeWorkspaceSetup,
  createTestUser,
  loginAsBareUser,
  shortId,
  test,
} from "$e2e/fixtures";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

const organizationIdByName = async (name: string) => {
  const organization = await prisma.organization.findFirstOrThrow({
    select: { id: true },
    where: { name },
  });

  return organization.id;
};

const readDomainRow = async (organizationId: string) => {
  const organization = await prisma.organization.findUniqueOrThrow({
    select: { emailDomain: true, emailDomainClaimedAt: true, letUsersJoinByDomain: true },
    where: { id: organizationId },
  });

  return {
    autoJoin: organization.letUsersJoinByDomain,
    claimRecorded: organization.emailDomainClaimedAt !== null,
    emailDomain: organization.emailDomain,
  };
};

const resetDomainRow = async (organizationId: string) => {
  await prisma.organization.update({
    data: { emailDomain: null, emailDomainClaimedAt: null, letUsersJoinByDomain: false },
    where: { id: organizationId },
  });
};

const domainHeading = (page: Page) =>
  page.getByRole("heading", { level: 3, name: "Email domain", exact: true });

const domainInput = (page: Page) => page.getByLabel("Domain", { exact: true });

const claimDomainButton = (page: Page) =>
  page.getByRole("button", { name: "Claim domain", exact: true });

const releaseDomainButton = (page: Page) =>
  page.getByRole("button", { name: "Release domain", exact: true });

test.describe("workspace email domain settings", () => {
  test("the owner claims and releases the workspace domain from settings", async ({ browser }) => {
    const domain = `${shortId()}.test`;
    const { context, page } = await loginAsBareUser(browser, `owner@${domain}`);

    await completeProfileSetup({ page, firstName: "Domain", lastName: "Settings" });
    const { name } = await completeWorkspaceSetup({ page, claimDomain: false });

    await expect(page).toHaveURL("/circles/general");

    const organizationId = await organizationIdByName(name);

    await page.goto("/settings/workspace/profile");

    await expect(domainHeading(page)).toBeVisible({ timeout: 30_000 });
    await expect(domainInput(page)).toHaveAttribute("id", "workspace-email-domain");

    await domainInput(page).fill(domain);

    await expect(
      page.getByRole("switch", { name: `Let anyone with @${domain} join`, exact: true }),
    ).toBeChecked();
    await expect(claimDomainButton(page)).toBeEnabled({ timeout: 30_000 });

    await claimDomainButton(page).click();

    await expect(
      page.getByText(`Anyone with an @${domain} email joins automatically.`),
    ).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => readDomainRow(organizationId), { timeout: 30_000 })
      .toEqual({ autoJoin: true, claimRecorded: true, emailDomain: domain });

    await releaseDomainButton(page).click();

    const releaseDialog = page.getByRole("alertdialog", { name: `Release ${domain}?` });
    await expect(releaseDialog).toBeVisible();

    await releaseDialog.getByRole("button", { name: "Release", exact: true }).click();

    await expect(claimDomainButton(page)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(async () => (await readDomainRow(organizationId)).emailDomain, { timeout: 30_000 })
      .toBeNull();

    await context.close();
  });

  test("an admin sees the domain as read-only", async ({
    browser,
    playwright,
    workspaceActors,
  }) => {
    const admin = await createTestUser({
      organizationId: workspaceActors.workspace.id,
      role: "admin",
    });
    const session = await createAuthenticatedSession({
      apiRequest: playwright.request,
      email: admin.email,
      expectedOrganizationId: workspaceActors.workspace.id,
    });
    const context = await browser.newContext({
      ...DESKTOP_CONTEXT_OPTIONS,
      storageState: session.storageState,
    });
    const page = await context.newPage();

    try {
      await page.goto("/settings/workspace/profile");

      await expect(domainHeading(page)).toBeVisible({ timeout: 30_000 });
      await expect(
        page.getByText("No domain claimed. Only the workspace owner can claim one."),
      ).toBeVisible({ timeout: 30_000 });
      await expect(claimDomainButton(page)).toBeHidden();
      await expect(domainInput(page)).toBeHidden();

      const domain = `${shortId()}.test`;
      await claimTestWorkspaceDomain({ domain, orgId: workspaceActors.workspace.id });

      await page.reload();

      await expect(
        page.getByText(`Anyone with an @${domain} email joins automatically.`),
      ).toBeVisible({ timeout: 30_000 });
      await expect(releaseDomainButton(page)).toBeHidden();
    } finally {
      await resetDomainRow(workspaceActors.workspace.id);
      await context.close();
      await signOutAuthenticatedSession(session.requestContext);
      await admin.deleteUser();
    }
  });
});
