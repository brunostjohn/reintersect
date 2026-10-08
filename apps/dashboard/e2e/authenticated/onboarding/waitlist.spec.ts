import type { Browser, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { REFERRAL_CODE_MAX_USES } from "@reintersect/effect/workspaceAccess";
import { Duration } from "effect";
import {
  approveTestDomain,
  completeOTP,
  completeProfileSetup,
  countTestWorkspacesByName,
  createTestInviteCode,
  createTestUser,
  createTestWorkspace,
  createWorkspaceFromPicker,
  loginViaOTP,
  requestOTPForNewEmail,
  revokeTestInviteCode,
  shortId,
  waitForCircleSidebar,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { loginAs, test } from "$e2e/fixtures/users";

const WAITLIST_LINE =
  "Reintersect is invite only for now. You're on the waitlist and we'll email you when you're in.";

const CODE_ERRORS = {
  notFound: "That code doesn't exist. Check it and try again.",
  usedUp: "That code has been used up.",
  expired: "That code has expired.",
  ownWorkspace:
    "That's your own workspace's referral code. Ask someone at another team for theirs.",
};

const waitingEmail = (label: string) => `${label}-${shortId()}@waitlist-${shortId()}.test`;

const workspaceName = () => `E2E Waitlist ${shortId()}`;

const workspaceForm = (page: Page) => ({
  name: page.getByLabel("Your workspace's name"),
  inviteCode: page.getByLabel("Invite code"),
  submit: page.getByRole("button", { name: "Continue", exact: true }),
});

const createWorkspaceResponse = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/workspace",
  );

const signUpToWorkspaceStep = async (browser: Browser, email: string) => {
  const { context, page } = await requestOTPForNewEmail(browser, email);

  await completeOTP(page);
  await completeProfileSetup({ page });
  await expect(page).toHaveURL("/onboarding/workspace", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: `not ${email}?` })).toBeVisible();

  return { context, page };
};

interface SubmitWorkspaceOptions {
  page: Page;
  name: string;
  inviteCode: string;
}

const submitWorkspace = async ({ page, name, inviteCode }: SubmitWorkspaceOptions) => {
  const form = workspaceForm(page);

  await form.name.fill(name);
  await form.inviteCode.fill(inviteCode);
  await form.submit.click();
};

test.describe("invite-code waitlist", () => {
  test("a new account reaches the workspace step and needs an invite code", async ({ browser }) => {
    const { context, page } = await signUpToWorkspaceStep(browser, waitingEmail("new"));
    const form = workspaceForm(page);

    await expect(form.inviteCode).toBeVisible();
    await expect(page.getByText(WAITLIST_LINE)).toBeVisible();
    await expect(form.submit).toBeDisabled();

    await form.name.fill(workspaceName());
    await expect(form.submit).toBeDisabled();

    await form.inviteCode.fill("K7QF2MXP");
    await expect(form.submit).toBeEnabled();

    await context.close();
  });

  test("a made-up or revoked code is turned away and creates nothing", async ({ browser }) => {
    const revokedCode = await createTestInviteCode();
    await revokeTestInviteCode(revokedCode);
    const { context, page } = await signUpToWorkspaceStep(browser, waitingEmail("unknown"));
    const name = workspaceName();

    for (const inviteCode of ["NOSUCHCODE", revokedCode]) {
      const response = createWorkspaceResponse(page);
      await submitWorkspace({ page, name, inviteCode });
      expect((await response).status()).toBe(400);
      await expect(page.getByText(CODE_ERRORS.notFound)).toBeVisible();
    }

    await expect(page).toHaveURL("/onboarding/workspace");
    expect(await countTestWorkspacesByName(name)).toBe(0);

    await context.close();
  });

  test("a one-time code lets one person in and is used up after that", async ({ browser }) => {
    test.slow();

    const inviteCode = await createTestInviteCode({ maxUses: 1 });
    const first = await signUpToWorkspaceStep(browser, waitingEmail("first"));

    await submitWorkspace({ page: first.page, name: workspaceName(), inviteCode });
    await expect(first.page).toHaveURL("/onboarding/domain", { timeout: 30_000 });
    await first.context.close();

    const second = await signUpToWorkspaceStep(browser, waitingEmail("second"));
    const name = workspaceName();

    await submitWorkspace({ page: second.page, name, inviteCode });
    await expect(second.page.getByText(CODE_ERRORS.usedUp)).toBeVisible();
    await expect(second.page).toHaveURL("/onboarding/workspace");
    expect(await countTestWorkspacesByName(name)).toBe(0);

    await second.context.close();
  });

  test("an expired code says it has expired", async ({ browser }) => {
    const inviteCode = await createTestInviteCode({
      expiresAt: new Date(Date.now() - Duration.toMillis(Duration.hours(1))),
    });
    const { context, page } = await signUpToWorkspaceStep(browser, waitingEmail("expired"));
    const name = workspaceName();

    await submitWorkspace({ page, name, inviteCode });
    await expect(page.getByText(CODE_ERRORS.expired)).toBeVisible();
    expect(await countTestWorkspacesByName(name)).toBe(0);

    await context.close();
  });

  test("an invite link opened before signing in fills in the code", async ({ browser }) => {
    const inviteCode = await createTestInviteCode();
    const context = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const page = await context.newPage();
    const form = workspaceForm(page);

    await page.goto(`/auth?code=${inviteCode}`);
    await loginViaOTP(page, waitingEmail("link"));
    await completeProfileSetup({ page });

    await expect(page).toHaveURL("/onboarding/workspace", { timeout: 30_000 });
    await expect(form.inviteCode).toHaveValue(inviteCode);

    await form.name.fill(workspaceName());
    await form.submit.click();
    await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });

    await context.close();
  });

  test("an email on a pre-approved domain creates a workspace without a code", async ({
    browser,
  }) => {
    const { domain } = await approveTestDomain(`approved-${shortId()}.test`);
    const { context, page } = await signUpToWorkspaceStep(browser, `owner@${domain}`);
    const form = workspaceForm(page);

    await expect(form.inviteCode).toBeHidden();
    await expect(page.getByText(WAITLIST_LINE)).toBeHidden();

    await form.name.fill(workspaceName());
    await form.submit.click();
    await expect(page).toHaveURL("/onboarding/domain", { timeout: 30_000 });

    await context.close();
  });

  test("a referral code works for another team but not inside its own workspace", async ({
    browser,
  }) => {
    test.slow();

    const workspace = await createTestWorkspace();
    const member = await createTestUser({
      email: waitingEmail("member"),
      organizationId: workspace.id,
    });
    const inviteCode = await createTestInviteCode({
      maxUses: REFERRAL_CODE_MAX_USES,
      organizationId: workspace.id,
    });
    const memberPage = await loginAs(browser, member.email);

    await waitForCircleSidebar(memberPage);
    const { dialog, name } = await createWorkspaceFromPicker({ page: memberPage, inviteCode });
    await expect(dialog.getByText(CODE_ERRORS.ownWorkspace)).toBeVisible();
    expect(await countTestWorkspacesByName(name)).toBe(0);
    await memberPage.context().close();

    const outsider = await signUpToWorkspaceStep(browser, waitingEmail("outsider"));

    await submitWorkspace({ page: outsider.page, name: workspaceName(), inviteCode });
    await expect(outsider.page).toHaveURL("/onboarding/domain", { timeout: 30_000 });
    await outsider.context.close();

    await member.deleteUser();
    await workspace.deleteWorkspace();
  });
});
