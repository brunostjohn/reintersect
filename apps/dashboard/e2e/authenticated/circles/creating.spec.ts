import { expect } from "@playwright/test";
import {
  fillCreateCircleDialogFields,
  makeCircle,
  openCreateCircleDialog,
  test,
} from "$e2e/fixtures";
import { shortId } from "$e2e/fixtures/shortId";

test.describe("Creating circles", () => {
  test("admin can create a circle", async ({ adminPage }) => {
    const { name, slug, emoji, deleteCircle } = await makeCircle({ page: adminPage });

    await expect(adminPage).toHaveURL(`/circles/${slug}`);
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toBeVisible();
    await expect(adminPage.getByTestId("circleButton").filter({ hasText: name })).toContainText(
      emoji,
    );

    await deleteCircle();
  });

  test("admin can create a circle with a custom slug", async ({ adminPage }) => {
    const explicitSlug = `e2e-custom-${shortId()}`;
    const { name, slug, emoji, deleteCircle } = await makeCircle({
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
    const { deleteCircle } = await makeCircle({
      page: adminPage,
      explicitSlug,
    });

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

  test("admin can delete a circle and recreate it with the same slug", async ({ adminPage }) => {
    const explicitSlug = `e2e-recreate-${shortId()}`;

    const { slug, deleteCircle } = await makeCircle({ page: adminPage, explicitSlug });

    await deleteCircle();

    const { slug: recreatedSlug, deleteCircle: deleteRecreatedCircle } = await makeCircle({
      page: adminPage,
      explicitSlug,
    });

    expect(recreatedSlug).toBe(slug);
    await expect(adminPage).toHaveURL(`/circles/${recreatedSlug}`);

    await deleteRecreatedCircle();
  });

  test("cannot submit with an empty name", async ({ adminPage }) => {
    await openCreateCircleDialog(adminPage);

    await fillCreateCircleDialogFields({
      page: adminPage,
      name: `temp-name-${shortId()}`,
    });

    await adminPage.locator("#name").fill("");

    const createDialog = adminPage.getByRole("dialog", { name: /Create new circle/i });
    await createDialog.getByRole("button", { name: /^Create$/ }).click();

    await expect(adminPage).toHaveURL("/");
    await expect(createDialog).toBeVisible();
    await expect(createDialog.getByText("Name cannot be empty")).toBeVisible();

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
