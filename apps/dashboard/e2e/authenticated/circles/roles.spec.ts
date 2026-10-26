import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  createCircle,
  expectCircleMemberRole,
  leaveCircle,
  removeMemberFromCircle,
  setCircleMemberRole,
  test,
} from "$e2e/fixtures";

test.describe("Circle roles", () => {
  test("invited member cannot see admin controls", async ({
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(circle.url);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(circle.name, { exact: true })).toBeVisible();

    await expect(team.getByRole("button", { name: /Add member/i })).toHaveCount(0);
    await team.getByRole("button", { name: "More circle actions" }).click();
    await expect(testUserPage.getByRole("menuitem", { name: "Add members" })).toHaveCount(0);
    await expect(testUserPage.getByRole("menuitem", { name: "Circle settings" })).toBeVisible();

    await testUserPage.goto(`/settings/circle/${circle.slug}/members`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/settings/circle/${circle.slug}/members`);
    await expect(testUserPage.getByRole("list", { name: "Members", exact: true })).toBeVisible();
    await expect(testUserPage.getByRole("combobox", { name: /Role for/ })).toHaveCount(0);
    await expect(testUserPage.getByRole("button", { name: /Add members/i })).toHaveCount(0);
    await expect(testUserPage.getByRole("button", { name: /^Delete Circle$/ })).toHaveCount(0);

    await circle.deleteCircle();
  });

  test("promoted circle admin can open settings", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "admin",
      memberEmail: testUser.email,
    });

    await expect(
      testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }),
    ).toBeVisible({ timeout: 30_000 });
    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(circle.url);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(circle.name, { exact: true })).toBeVisible();

    await team.getByRole("button", { name: "More circle actions" }).click();
    const circleSettingsButton = testUserPage.getByRole("menuitem", { name: "Circle settings" });
    await expect(circleSettingsButton).toBeVisible();
    await circleSettingsButton.click();
    await expect(testUserPage).toHaveURL(`/settings/circle/${circle.slug}`);
    await expect(testUserPage.getByRole("link", { name: "General" })).toBeVisible();
    await expect(testUserPage.getByRole("link", { name: /Members/ })).toBeVisible();

    await circle.deleteCircle();
  });

  test("promoted circle admin can add members", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "admin",
      memberEmail: testUser.email,
    });

    await expect(
      testUserPage.getByTestId("circleButton").filter({ hasText: circle.name }),
    ).toBeVisible({ timeout: 30_000 });
    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(circle.url);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(circle.name, { exact: true })).toBeVisible();

    const addMembersButton = team.getByRole("button", { name: /Add member/i });
    await expect(addMembersButton).toBeVisible();
    await addMembersButton.click();

    const addDialog = testUserPage.getByRole("dialog", { name: /Add people/i });
    await expect(addDialog).toBeVisible();
    await expect(addDialog.locator('[role="combobox"] input')).toBeVisible();

    await addDialog.getByRole("button", { name: "Close" }).click();
    await expect(addDialog).not.toBeVisible({ timeout: 10_000 });

    await circle.deleteCircle();
  });

  test("demoted member loses admin controls", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/settings/circle/${circle.slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/settings/circle/${circle.slug}`);
    await expect(
      testUserPage.getByText(circle.name, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();

    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "member",
      memberEmail: testUser.email,
    });

    await expect(testUserPage).toHaveURL(`/settings/circle/${circle.slug}`);
    const settingsNav = testUserPage.getByRole("navigation", { name: `${circle.name} settings` });
    await expect(
      settingsNav.getByRole("link", { name: /How this circle reaches you/ }),
    ).toBeVisible();
    await settingsNav.getByRole("link", { name: /Manage circle members/ }).click();
    await expect(testUserPage).toHaveURL(`/settings/circle/${circle.slug}/members`);
    await expect(testUserPage.getByRole("list", { name: "Members", exact: true })).toBeVisible();
    await expect(testUserPage.getByRole("button", { name: /Add members/i })).toHaveCount(0);
    await expect(testUserPage.getByRole("combobox", { name: /Role for/ })).toHaveCount(0);

    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(circle.url);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(circle.name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: /Add member/i })).toHaveCount(0);
    await team.getByRole("button", { name: "More circle actions" }).click();
    await expect(testUserPage.getByRole("menuitem", { name: "Circle settings" })).toBeVisible();

    await circle.deleteCircle();
  });

  test("owner can transfer ownership to another member", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "owner",
      memberEmail: testUser.email,
    });

    // Verify the previous owner is now Admin
    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: workspaceActors.admin.email,
      role: "admin",
    });

    // New owner should be able to see settings
    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });

    const team = testUserPage.locator("#team-wrapper");
    await team.getByRole("button", { name: "More circle actions" }).click();
    const editButton = testUserPage.getByRole("menuitem", { name: "Circle settings" });
    await expect(editButton).toBeVisible();

    // Clean up — new owner deletes the circle
    await circle.deleteCircle();
  });

  test("owner can leave and ownership transfers to the other member", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });

    // Owner (admin user) leaves the circle
    await leaveCircle({ page: adminPage, slug: circle.slug, kind: circle.kind });

    // testUser should now be the owner and able to see settings
    await testUserPage.goto(circle.url, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });

    const team = testUserPage.locator("#team-wrapper");
    await team.getByRole("button", { name: "More circle actions" }).click();
    const editButton = testUserPage.getByRole("menuitem", { name: "Circle settings" });
    await expect(editButton).toBeVisible();

    await circle.deleteCircle();
  });

  test("re-added member has member role after previously being promoted to admin", async ({
    adminPage,
    testUser,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      kind: "posts",
      members: [{ memberId: testUser.memberId }],
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await setCircleMemberRole({
      page: adminPage,
      circle,
      role: "admin",
      memberEmail: testUser.email,
    });
    await removeMemberFromCircle({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: testUser.email,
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

    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: circle.slug,
      memberEmail: testUser.email,
      role: "member",
    });

    await circle.deleteCircle();
  });
});
