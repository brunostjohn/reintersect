import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  expectCircleMemberRole,
  leaveCircle,
  makeCircle,
  removeMemberFromCircle,
  setCircleMemberRole,
  test,
} from "$e2e/fixtures";

test.describe("Circle roles", () => {
  test("invited member cannot see admin controls", async ({
    adminPage,
    testUser,
    testUserPage,
  }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    await expect(team.getByRole("button", { name: /Add member/i })).toHaveCount(0);
    await team.getByRole("button", { name: "More circle actions" }).click();
    await expect(testUserPage.getByRole("menuitem", { name: "Add members" })).toHaveCount(0);
    await expect(testUserPage.getByRole("menuitem", { name: "Edit circle" })).toHaveCount(0);

    await testUserPage.goto(`/settings/circle/${slug}/members`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);
    await expect(testUserPage.getByRole("button", { name: /Add members/i })).toHaveCount(0);
    await expect(testUserPage.getByRole("button", { name: /^Delete Circle$/ })).toHaveCount(0);

    await deleteCircle();
  });

  test("promoted circle admin can open settings", async ({ adminPage, testUser, testUserPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    await team.getByRole("button", { name: "More circle actions" }).click();
    const editCircleButton = testUserPage.getByRole("menuitem", { name: "Edit circle" });
    await expect(editCircleButton).toBeVisible();
    await editCircleButton.click();
    await expect(testUserPage).toHaveURL(`/settings/circle/${slug}`);
    await expect(testUserPage.getByRole("link", { name: "General" })).toBeVisible();
    await expect(testUserPage.getByRole("link", { name: /Members/ })).toBeVisible();

    await deleteCircle();
  });

  test("promoted circle admin can add members", async ({ adminPage, testUser, testUserPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    const addMembersButton = team.getByRole("button", { name: /Add member/i });
    await expect(addMembersButton).toBeVisible();
    await addMembersButton.click();

    const addDialog = testUserPage.getByRole("dialog", { name: /Add people/i });
    await expect(addDialog).toBeVisible();
    await expect(addDialog.locator('[role="combobox"] input')).toBeVisible();

    await addDialog.getByRole("button", { name: "Close" }).click();
    await expect(addDialog).not.toBeVisible({ timeout: 10_000 });

    await deleteCircle();
  });

  test("demoted member loses admin controls", async ({ adminPage, testUser, testUserPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/settings/circle/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/settings/circle/${slug}`);
    await expect(testUserPage.getByText(name, { exact: true }).first()).toBeVisible();

    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "member",
      memberEmail: testUser.email,
    });

    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: /Add member/i })).toHaveCount(0);
    await team.getByRole("button", { name: "More circle actions" }).click();
    await expect(testUserPage.getByRole("menuitem", { name: "Edit circle" })).toHaveCount(0);

    await deleteCircle();
  });

  test("owner can transfer ownership to another member", async ({
    adminPage,
    testUser,
    testUserPage,
    workspaceActors,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });

    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "owner",
      memberEmail: testUser.email,
    });

    // Verify the previous owner is now Admin
    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      memberEmail: workspaceActors.admin.email,
      role: "admin",
    });

    // New owner should be able to see settings
    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });

    const team = testUserPage.locator("#team-wrapper");
    await team.getByRole("button", { name: "More circle actions" }).click();
    const editButton = testUserPage.getByRole("menuitem", { name: "Edit circle" });
    await expect(editButton).toBeVisible();

    // Clean up — new owner deletes the circle
    await deleteCircle();
  });

  test("owner can leave and ownership transfers to the other member", async ({
    adminPage,
    testUser,
    testUserPage,
  }) => {
    const { slug, name } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });

    // Owner (admin user) leaves the circle
    await leaveCircle({ page: adminPage, slug });

    // testUser should now be the owner and able to see settings
    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });

    const team = testUserPage.locator("#team-wrapper");
    await team.getByRole("button", { name: "More circle actions" }).click();
    const editButton = testUserPage.getByRole("menuitem", { name: "Edit circle" });
    await expect(editButton).toBeVisible();

    // Clean up — new owner deletes the circle
    await testUserPage.goto(`/settings/circle/${slug}`, { waitUntil: "load" });
    const deleteCircleButton = testUserPage.getByRole("button", { name: "Delete circle…" });
    await expect(deleteCircleButton).toBeVisible();
    await deleteCircleButton.click();
    const confirmButton = testUserPage.getByRole("button", {
      name: `Delete ${name}`,
    });
    await expect(confirmButton).toBeVisible();
    await expect(confirmButton).toBeDisabled();
    await testUserPage.getByLabel("Circle name").fill(name);
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await expect(testUserPage).toHaveURL("/");
  });

  test("re-added member has member role after previously being promoted to admin", async ({
    adminPage,
    testUser,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      members: [
        {
          searchTerm: testUser.firstName,
          expectName: `${testUser.firstName} ${testUser.lastName}`,
          expectEmail: testUser.email,
        },
      ],
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "admin",
      memberEmail: testUser.email,
    });
    await removeMemberFromCircle({
      page: adminPage,
      circleSlug: slug,
      memberEmail: testUser.email,
    });
    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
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
      circleSlug: slug,
      memberEmail: testUser.email,
      role: "member",
    });

    await deleteCircle();
  });
});
