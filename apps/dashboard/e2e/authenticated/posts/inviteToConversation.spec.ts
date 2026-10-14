import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  completeJoinerOnboarding,
  completeOTP,
  completeProfileSetup,
  createCircle,
  createPost,
  findInviteRow,
  formatInviteUrl,
  getTestInviteByEmail,
  inviteEmailsField,
  shortId,
  test,
} from "$e2e/fixtures";
import { DESKTOP_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";

const INVITE_LANDING_LINE = "They'll open this conversation after they join.";

interface OpenInviteDialogOptions {
  circleId: string;
  landingPath: string;
  page: Page;
}

const openInviteDialog = async ({ circleId, landingPath, page }: OpenInviteDialogOptions) => {
  await page.goto(
    `/settings/workspace/invites?invite=true&landing=${encodeURIComponent(landingPath)}&circle=${circleId}`,
    { waitUntil: "load" },
  );

  const inviteDialog = page.getByRole("dialog", { name: "Invite members" });
  await expect(inviteDialog).toBeVisible();
  await expect(inviteDialog.getByText(INVITE_LANDING_LINE)).toBeVisible();

  return inviteDialog;
};

interface JoinFromInviteOptions {
  email: string;
  page: Page;
}

const joinFromInvite = async ({ email, page }: JoinFromInviteOptions) => {
  const invite = await getTestInviteByEmail(email);

  await page.goto(formatInviteUrl(invite.id, invite.email));
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForURL("/auth/otp");
  await completeOTP(page);

  await completeProfileSetup({ page });
  await completeJoinerOnboarding(page);
};

test.describe("Invite people to this conversation", () => {
  test("the conversation menu opens the invite dialog aimed at this conversation", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "public",
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
    });

    await post.navigateTo({ page: adminPage });

    await adminPage
      .getByRole("article", { name: "Original post", exact: true })
      .getByRole("button", { name: "More options", exact: true })
      .click();
    await adminPage.getByRole("menuitem", { name: "Invite people" }).click();

    await expect(adminPage).toHaveURL(
      (url) =>
        url.pathname === "/settings/workspace/members" &&
        url.searchParams.get("filter") === "pending" &&
        url.searchParams.get("invite") === "true" &&
        url.searchParams.get("landing") === post.url &&
        url.searchParams.get("circle") === circle.id,
    );
    expect(adminPage.url()).toContain(`landing=${encodeURIComponent(post.url)}`);

    const inviteDialog = adminPage.getByRole("dialog", { name: "Invite members" });
    await expect(inviteDialog).toBeVisible();
    await expect(inviteDialog.getByText(INVITE_LANDING_LINE)).toBeVisible();

    await post.deletePost();
    await circle.deleteCircle();
  });

  test("an invitee lands on the conversation after joining", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    test.slow();

    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "public",
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
    });
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;

    const inviteDialog = await openInviteDialog({
      circleId: circle.id,
      landingPath: post.url,
      page: adminPage,
    });
    await expect(
      inviteDialog.getByText(`They'll be added to ${circle.emoji} ${circle.name}.`),
    ).toBeVisible();

    await inviteEmailsField(adminPage).fill(inviteeEmail);
    await adminPage.getByRole("button", { name: "Send Invite", exact: true }).click();
    await expect(findInviteRow(adminPage, inviteeEmail)).toBeVisible({ timeout: 30_000 });

    const inviteeContext = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const inviteePage = await inviteeContext.newPage();

    await joinFromInvite({ email: inviteeEmail, page: inviteePage });

    await expect(inviteePage).toHaveURL(post.url, { timeout: 30_000 });
    await expect(inviteePage.getByTestId("postTitle").getByText(post.title)).toBeVisible({
      timeout: 30_000,
    });

    await inviteeContext.close();
    await post.deletePost();
    await circle.deleteCircle();
  });

  test("an invitee to a private circle can open the conversation after joining", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    test.slow();

    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "private",
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
    });
    const inviteeEmail = `e2e-${shortId()}@reintersect.com`;

    await openInviteDialog({ circleId: circle.id, landingPath: post.url, page: adminPage });

    await inviteEmailsField(adminPage).fill(inviteeEmail);
    await adminPage.getByRole("button", { name: "Send Invite", exact: true }).click();
    await expect(findInviteRow(adminPage, inviteeEmail)).toBeVisible({ timeout: 30_000 });

    const inviteeContext = await browser.newContext(DESKTOP_CONTEXT_OPTIONS);
    const inviteePage = await inviteeContext.newPage();

    await joinFromInvite({ email: inviteeEmail, page: inviteePage });

    await expect(inviteePage).toHaveURL(post.url, { timeout: 30_000 });
    await expect(inviteePage.getByTestId("postTitle").getByText(post.title)).toBeVisible({
      timeout: 30_000,
    });

    await inviteeContext.close();
    await post.deletePost();
    await circle.deleteCircle();
  });

  test("an existing member is offered a circle addition instead of a rejection", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "private",
    });
    const post = await createPost({
      authorMemberId: workspaceActors.admin.memberId,
      circle,
    });
    const memberEmail = workspaceActors.user.email;

    const inviteDialog = await openInviteDialog({
      circleId: circle.id,
      landingPath: post.url,
      page: adminPage,
    });

    const emailInput = inviteEmailsField(adminPage);
    await emailInput.fill(memberEmail);
    await expect(adminPage.getByRole("option").filter({ hasText: memberEmail })).toBeVisible({
      timeout: 30_000,
    });
    await emailInput.pressSequentially(",");

    await expect(
      adminPage.getByRole("button", { name: `Remove ${memberEmail}`, exact: true }),
    ).toBeVisible();
    await expect(
      adminPage.getByRole("button", { name: `Remove invalid ${memberEmail}`, exact: true }),
    ).toBeHidden();
    await expect(adminPage.getByText("This person is already in this workspace")).toBeHidden();
    await expect(inviteDialog.getByText("Add to circle")).toBeVisible();

    const sendInvite = adminPage.getByRole("button", { name: "Send Invite", exact: true });
    await expect(sendInvite).toBeEnabled();
    await sendInvite.click();

    await expect(adminPage.getByText("Added to circle")).toBeVisible({ timeout: 30_000 });
    await awaitServerMutations(adminPage);

    await post.navigateTo({ page: userPage });

    await post.deletePost();
    await circle.deleteCircle();
  });
});
