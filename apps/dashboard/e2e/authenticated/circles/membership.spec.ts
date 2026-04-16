import { expect } from "@playwright/test";
import {
  addMemberToCircle,
  makeCircle,
  removeMemberFromCircle,
  test,
  waitForCircleSidebar,
} from "$e2e/fixtures";

test.describe("Circle membership", () => {
  test("user does not see a circle they are not a member of", async ({
    adminPage,
    testUserPage,
  }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");
    await waitForCircleSidebar(testUserPage);

    await expect(testUserPage.getByTestId("circleButton").filter({ hasText: name })).toHaveCount(0);

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(
      testUserPage.getByText(/This circle does not exist or has been deleted/i),
    ).toBeVisible();

    await deleteCircle();
  });

  test("user sees a circle in the sidebar after being added to it", async ({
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

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");
    await waitForCircleSidebar(testUserPage);

    await expect(testUserPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();

    await testUserPage.getByTestId("circleButton").filter({ hasText: name }).click();
    await expect(testUserPage).toHaveURL(`/circles/${slug}`);
    await expect(
      testUserPage.locator("#team-wrapper").getByText(name, { exact: true }),
    ).toBeVisible();

    await deleteCircle();
  });

  test("user does not see a circle after being removed from it", async ({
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

    await removeMemberFromCircle({
      page: adminPage,
      circleSlug: slug,
      memberEmail: testUser.email,
    });

    await testUserPage.goto("/", { waitUntil: "load" });
    await expect(testUserPage).toHaveURL("/");
    await waitForCircleSidebar(testUserPage);

    await expect(testUserPage.getByTestId("circleButton").filter({ hasText: name })).toHaveCount(0);

    await testUserPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(
      testUserPage.getByText(/This circle does not exist or has been deleted/i),
    ).toBeVisible();

    await deleteCircle();
  });
});
