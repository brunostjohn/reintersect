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

    const settingsDialogName = `${name} Settings`;

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    await expect(team.getByRole("button", { name: /Add members/i })).toHaveCount(0);
    await expect(team.getByTestId("circleEditSettingsTrigger")).toHaveCount(0);

    await testUserPage.goto(`/circles/${slug}?edit=true&editPage=members`, { waitUntil: "load" });
    await expect(testUserPage.getByRole("dialog", { name: settingsDialogName })).toHaveCount(0);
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

    const editCircleButton = team.getByTestId("circleEditSettingsTrigger");
    await expect(editCircleButton).toBeVisible();
    await editCircleButton.click();

    const settingsDialogName = `${name} Settings`;
    await expect(testUserPage.getByRole("dialog", { name: settingsDialogName })).toBeVisible();
    await testUserPage.keyboard.press("Escape");
    await expect(testUserPage.getByRole("dialog", { name: settingsDialogName })).not.toBeVisible();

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

    const addMembersButton = team.getByRole("button", { name: /Add members/i });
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

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: /Add members/i })).toBeVisible();

    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "member",
      memberEmail: testUser.email,
    });

    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    await expect(team.getByText(name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: /Add members/i })).toHaveCount(0);
    await expect(team.getByTestId("circleEditSettingsTrigger")).toHaveCount(0);

    await deleteCircle();
  });

  test("owner can transfer ownership to another member", async ({
    adminPage,
    testUser,
    testUserPage,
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
      memberEmail: "brunost.john@icloud.com",
      role: "admin",
    });

    // New owner should be able to see settings
    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });

    const team = testUserPage.locator("#team-wrapper");
    const editButton = team.getByTestId("circleEditSettingsTrigger");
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
    const editButton = team.getByTestId("circleEditSettingsTrigger");
    await expect(editButton).toBeVisible();

    // Clean up — new owner deletes the circle
    await testUserPage.goto(`/circles/${slug}?edit=true`, { waitUntil: "load" });
    const deleteCircleButton = testUserPage.getByRole("button", { name: /^Delete Circle$/ });
    await expect(deleteCircleButton).toBeVisible();
    await deleteCircleButton.click();
    const confirmButton = testUserPage.getByRole("button", {
      name: `Delete ${name}`,
    });
    await expect(confirmButton).toBeVisible();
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
