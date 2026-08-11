import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  createCircle,
  removeMemberFromCircle,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";

test.describe("Circle membership", () => {
  test("explains why public circle members cannot be removed", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      members: [{ memberId: workspaceActors.user.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      visibility: "public",
    });

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

    const memberRow = adminPage.getByRole("row").filter({ hasText: workspaceActors.user.email });
    await expect(memberRow).toBeVisible();
    await memberRow.getByRole("button", { name: "Member actions unavailable" }).hover();

    const publicCircleTooltip = adminPage.getByText(
      "Members cannot be removed from a public circle.",
      { exact: true },
    );
    await expect(publicCircleTooltip).toBeVisible();
    await expect(publicCircleTooltip).toHaveAttribute("data-side", "top");

    await circle.deleteCircle();
  });

  test("explains why an owner cannot be removed", async ({ adminPage, workspaceActors }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await adminPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });

    const ownerRow = adminPage.getByRole("row").filter({ hasText: "Owner" });
    await expect(ownerRow).toBeVisible();
    await ownerRow.getByRole("button", { name: "Member actions unavailable" }).hover();

    const ownerTooltip = adminPage.getByText("Owners cannot be removed from a circle.", {
      exact: true,
    });
    await expect(ownerTooltip).toBeVisible();
    await expect(ownerTooltip).toHaveAttribute("data-side", "top");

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

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");
    await waitForCircleSidebar(testUserPage);

    await expect(
      testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }),
    ).toBeVisible();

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

    await removeMemberFromCircle({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: testUser.email,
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
});
