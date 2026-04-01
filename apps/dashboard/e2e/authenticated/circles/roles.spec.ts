import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  expectCircleMemberRole,
  makeCircle,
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
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });

    const settingsDialogName = `${name} Settings`;

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    await expect(team.getByRole("button", { name: "Add member" })).toHaveCount(0);
    await expect(team.getByTestId("circleEditSettingsTrigger")).toHaveCount(0);

    await testUserPage.goto(`/circles/${slug}?edit=true&editPage=members`, { waitUntil: "load" });
    await expect(testUserPage.getByRole("dialog", { name: settingsDialogName })).toHaveCount(0);
    await expect(testUserPage.getByRole("button", { name: "Add member" })).toHaveCount(0);
    await expect(testUserPage.getByRole("button", { name: /^Delete Circle$/ })).toHaveCount(0);

    await deleteCircle();
  });

  test("promoted circle admin can open settings", async ({ adminPage, testUser, testUserPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "Admin",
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
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "Admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();

    await expect(team.getByRole("button", { name: "Add member" })).toBeVisible();
    await team.getByRole("button", { name: "Add member" }).click();

    const settingsDialogName = `${name} Settings`;
    await expect(testUserPage.getByRole("dialog", { name: settingsDialogName })).toBeVisible();
    await expect(testUserPage.getByPlaceholder("Search for a teammate...")).toBeVisible();

    await deleteCircle();
  });

  test("demoted member loses admin controls", async ({ adminPage, testUser, testUserPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "Admin",
      memberEmail: testUser.email,
    });

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    const team = testUserPage.locator("#team-wrapper");
    await expect(team.getByText(name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: "Add member" })).toBeVisible();

    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "Member",
      memberEmail: testUser.email,
    });

    await testUserPage.reload({ waitUntil: "load" });
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);

    await expect(team.getByText(name, { exact: true })).toBeVisible();
    await expect(team.getByRole("button", { name: "Add member" })).toHaveCount(0);
    await expect(team.getByTestId("circleEditSettingsTrigger")).toHaveCount(0);

    await deleteCircle();
  });

  test("re-added member has member role after previously being promoted to admin", async ({
    adminPage,
    testUser,
  }) => {
    const { slug, deleteCircle } = await makeCircle({ page: adminPage });

    const { removeFromCircle } = await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });
    await setCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      role: "Admin",
      memberEmail: testUser.email,
    });
    await removeFromCircle();
    await addMemberToCircle({
      page: adminPage,
      circleSlug: slug,
      searchTerm: testUser.firstName,
      expectNameInMembersTable: `${testUser.firstName} ${testUser.lastName}`,
      expectEmailInMembersTable: testUser.email,
    });

    await expectCircleMemberRole({
      page: adminPage,
      circleSlug: slug,
      memberEmail: testUser.email,
      role: "Member",
    });

    await deleteCircle();
  });
});
