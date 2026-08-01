import { expect } from "@playwright/test";
import { makeCircle, test } from "$e2e/fixtures";

test.describe("Circle description", () => {
  test("owner can autosave, reload, and clear a circle description", async ({ adminPage }) => {
    const { name, slug, deleteCircle } = await makeCircle({ page: adminPage });
    const description = "Product decisions, planning, and shared context. ".repeat(9).trim();

    await adminPage.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });

    const descriptionField = adminPage.getByRole("textbox", { name: "Description" });
    const saveStatus = adminPage.getByRole("status");

    await expect(descriptionField).toBeEmpty();

    await descriptionField.fill("Initial circle description");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(
      adminPage.getByText("Initial circle description", { exact: true }).first(),
    ).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "Expand circle description" })).toHaveCount(
      0,
    );

    await adminPage.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });

    await descriptionField.fill(description);
    await expect(saveStatus).not.toHaveText("Saved");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await adminPage.reload({ waitUntil: "load" });
    await expect(descriptionField).toHaveValue(description);

    await adminPage.goto(`/circles/${slug}`, { waitUntil: "load" });
    await expect(adminPage.getByRole("heading", { name })).toBeVisible();
    const visibleDescription = adminPage.getByText(description, { exact: true }).first();
    await expect(visibleDescription).toBeVisible();

    const descriptionDisclosure = adminPage.getByRole("button", {
      name: "Expand circle description",
    });
    await expect(descriptionDisclosure).toBeVisible();
    await visibleDescription.click();
    await expect(
      adminPage.getByRole("button", { name: "Collapse circle description" }),
    ).toBeVisible();

    await adminPage.goto(`/settings/circle/${slug}/general`, { waitUntil: "load" });

    await descriptionField.fill("");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await adminPage.reload({ waitUntil: "load" });
    await expect(descriptionField).toBeEmpty();

    await deleteCircle();
  });
});
