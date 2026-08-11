import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  deleteCircle as deleteCircleThroughUI,
  fillCreateCircleDialogFields,
  makeCircleThroughUI,
  openCreateCircleDialog,
  test,
} from "$e2e/fixtures";
import { shortId } from "$e2e/fixtures/shortId";

test.describe("Creating circles", () => {
  test("admin can create a circle", async ({ adminPage }) => {
    const { name, slug, emoji, deleteCircle } = await makeCircleThroughUI({ page: adminPage });

    await expect(adminPage).toHaveURL(`/circles/${slug}`);
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toContainText(
      emoji,
    );

    await deleteCircle();
  });

  test("admin can create a circle with a custom slug", async ({ adminPage }) => {
    const explicitSlug = `e2e-custom-${shortId()}`;
    const { name, slug, emoji, deleteCircle } = await makeCircleThroughUI({
      page: adminPage,
      explicitSlug,
    });

    expect(slug).toBe(explicitSlug);
    await expect(adminPage).toHaveURL(`/circles/${explicitSlug}`);
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toContainText(
      emoji,
    );

    await deleteCircle();
  });

  test("admin cannot create a circle with a duplicate slug", async ({ adminPage }) => {
    const explicitSlug = `e2e-dup-${shortId()}`;
    const { deleteCircle } = await makeCircleThroughUI({
      page: adminPage,
      explicitSlug,
    });
    await awaitServerMutations(adminPage);

    await openCreateCircleDialog(adminPage);

    const secondName = `E2E Circle dup ${shortId()}`;
    await fillCreateCircleDialogFields({
      page: adminPage,
      name: secondName,
      explicitSlug,
    });

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    await expect(createDialog.getByText("Taken")).toBeVisible();
    await expect(createDialog.getByRole("button", { name: /^Create$/ })).toBeDisabled();

    await createDialog.getByRole("button", { name: /^Cancel$/ }).click();
    await expect(createDialog).toBeHidden();

    await deleteCircle();
  });

  test("admin can delete a circle and recreate it with the same slug", async ({
    adminPage,
    workspaceActors,
  }) => {
    const explicitSlug = `e2e-recreate-${shortId()}`;
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      slug: explicitSlug,
    });

    try {
      await deleteCircleThroughUI({ page: adminPage, name: circle.name, slug: circle.slug });
      await awaitServerMutations(adminPage);

      const recreatedCircle = await makeCircleThroughUI({ page: adminPage, explicitSlug });

      try {
        expect(recreatedCircle.slug).toBe(circle.slug);
        await expect(adminPage).toHaveURL(`/circles/${recreatedCircle.slug}`);
      } finally {
        await recreatedCircle.deleteCircle();
        await awaitServerMutations(adminPage);
      }
    } finally {
      await circle.deleteCircle();
    }
  });

  test("cannot submit with an empty name", async ({ adminPage }) => {
    await openCreateCircleDialog(adminPage);

    await fillCreateCircleDialogFields({
      page: adminPage,
      name: `temp-name-${shortId()}`,
    });

    await adminPage.locator("#name").fill("");

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    await expect(createDialog.getByRole("button", { name: /^Create$/ })).toBeDisabled();
    await expect(adminPage).toHaveURL("/");
    await expect(createDialog).toBeVisible();

    await createDialog.getByRole("button", { name: /^Cancel$/ }).click();
    await expect(createDialog).toBeHidden();
  });

  test("cannot submit with an invalid slug", async ({ adminPage }) => {
    await openCreateCircleDialog(adminPage);

    await fillCreateCircleDialogFields({
      page: adminPage,
      name: `E2E invalid slug ${shortId()}`,
    });

    await adminPage.locator("#slug input").fill("bad_underscore");

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    await expect(
      createDialog.getByText("Slug can only contain lowercase letters, numbers, and hyphens"),
    ).toBeVisible();
    await expect(createDialog.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
    await expect(adminPage).toHaveURL("/");
    await expect(createDialog).toBeVisible();

    await createDialog.getByRole("button", { name: /^Cancel$/ }).click();
    await expect(createDialog).toBeHidden();
  });
});
