import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  createCircle,
  removeMemberFromCircle,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";

test.describe("Circle membership", () => {
  test("does not offer removal from a public circle", async ({ adminPage, workspaceActors }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "public",
    });

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

    const memberRow = adminPage
      .locator("[data-member-row]")
      .filter({ hasText: workspaceActors.user.email });
    await expect(memberRow).toBeVisible();
    await memberRow.getByRole("button", { name: /^Actions for / }).click();

    await expect(adminPage.getByRole("menuitem", { name: "Copy email" })).toBeVisible();
    await expect(adminPage.getByRole("menuitem", { name: "Remove from circle…" })).toHaveCount(0);

    await circle.deleteCircle();
  });

  test("does not offer removal of the owner", async ({ adminPage, workspaceActors }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

    const ownerRow = adminPage
      .locator("[data-member-row]")
      .filter({ hasText: workspaceActors.admin.email });
    await expect(ownerRow).toBeVisible();
    await expect(
      ownerRow.getByText("Owner", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await ownerRow.getByRole("button", { name: /^Actions for / }).click();

    await expect(adminPage.getByRole("menuitem", { name: "Edit profile" })).toBeVisible();
    await expect(adminPage.getByRole("menuitem", { name: "Remove from circle…" })).toHaveCount(0);

    await circle.deleteCircle();
  });

  test("user does not see a circle they are not a member of", async ({
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");
    await waitForCircleSidebar(testUserPage);

    await expect(
      testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }),
    ).toHaveCount(0);

    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(
      testUserPage.getByText(/This circle does not exist or has been deleted/i),
    ).toBeVisible();

    await circle.deleteCircle();
  });

  test("user sees a circle in the sidebar after being added to it", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: circle.slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });

    await expect(
      testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }),
    ).toBeVisible({ timeout: 30_000 });

    await testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }).click();
    await expect(testUserPage).toHaveURL(circle.url);
    await expect(
      testUserPage.locator("#team-wrapper").getByText(circle.name, { exact: true }),
    ).toBeVisible();

    await circle.deleteCircle();
  });

  test("user does not see a circle after being removed from it", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const circleButton = testUserPage.getByTestId("circleButton").filter({ hasText: circle.name });

    await testUserPage.goto("/", { waitUntil: "load" });
    await waitForCircleSidebar(testUserPage);
    await expect(circleButton).toBeVisible({ timeout: 30_000 });

    await removeMemberFromCircle({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: testUser.email,
    });

    await expect(circleButton).toHaveCount(0, { timeout: 30_000 });

    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(
      testUserPage.getByText(/This circle does not exist or has been deleted/i),
    ).toBeVisible();

    await circle.deleteCircle();
  });
});
