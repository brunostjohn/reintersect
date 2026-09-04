import { expect } from "@playwright/test";
import {
  claimTestWorkspaceDomain,
  completeJoinerOnboarding,
  completeOTP,
  completeProfileSetup,
  completeWorkspaceSetup,
  createTestWorkspace,
  getCurrentWorkspaceName,
  loginAsBareUser,
  requestOTPForNewEmail,
  shortId,
} from "$e2e/fixtures";
import { test } from "$e2e/fixtures/users";

test.describe("joining a workspace by email domain", () => {
  test("a claimed domain takes a new teammate straight into the workspace", async ({ browser }) => {
    const domain = `${shortId()}.test`;
    const owner = await loginAsBareUser(browser, `owner@${domain}`);

    await completeProfileSetup({ page: owner.page, firstName: "Domain", lastName: "Owner" });
    const { name } = await completeWorkspaceSetup({ page: owner.page, claimDomain: true });

    await expect(owner.page).toHaveURL("/circles/general");
    await owner.context.close();

    const joiner = await requestOTPForNewEmail(browser, `member@${domain}`);

    await expect(joiner.page.getByText(`You'll join ${name} once you're in.`)).toBeVisible();
    await completeOTP(joiner.page);

    await completeProfileSetup({ page: joiner.page, firstName: "Domain", lastName: "Joiner" });
    await completeJoinerOnboarding(joiner.page);

    await expect(joiner.page).toHaveURL("/circles/general");
    await expect(getCurrentWorkspaceName(joiner.page)).toHaveText(name, { timeout: 30_000 });

    await joiner.context.close();
  });

  test("an existing account is offered the workspace and can turn it down", async ({ browser }) => {
    const domain = `${shortId()}.test`;
    const claimed = await createTestWorkspace();
    const member = await loginAsBareUser(browser, `member@${domain}`);

    await completeProfileSetup({ page: member.page, firstName: "Domain", lastName: "Member" });
    const own = await completeWorkspaceSetup({ page: member.page });

    await expect(member.page).toHaveURL("/circles/general");

    await claimTestWorkspaceDomain({ domain, orgId: claimed.id });

    await member.page.goto("/");

    await expect(member.page).toHaveURL(/\/onboarding\/join-offer/);
    await expect(member.page.getByText(`Join ${claimed.name}?`)).toBeVisible();

    await member.page.getByRole("button", { name: "Not now" }).click();

    await expect(member.page).toHaveURL("/");
    await expect(getCurrentWorkspaceName(member.page)).toHaveText(own.name, { timeout: 30_000 });

    await member.page.reload();

    await expect(getCurrentWorkspaceName(member.page)).toHaveText(own.name, { timeout: 30_000 });
    await expect(member.page).not.toHaveURL(/\/onboarding\/join-offer/);

    await member.context.close();
    await claimed.deleteWorkspace();
  });
});
