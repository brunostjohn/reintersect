import { expect } from "@playwright/test";
import { createCircle, test } from "$e2e/fixtures";

test.describe("Circle description", () => {
  test("owner can autosave, reload, and clear a circle description", async ({
    adminPage,
    workspaceActors,
  }) => {
    const circle = await createCircle({
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    const description = "Product decisions, planning, and shared context. ".repeat(9).trim();

    await circle.navigateToSettings({ page: adminPage, section: "general" });

    const descriptionField = adminPage.getByRole("textbox", { name: "Description" });
    const saveStatus = adminPage.locator("svelte=CircleDescriptionForm").getByRole("status");

    await expect(descriptionField).toBeEmpty();

    await descriptionField.click();
    await descriptionField.fill("Initial circle description");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await circle.navigateTo({ page: adminPage });
    await expect(
      adminPage.getByText("Initial circle description", { exact: true }).first(),
    ).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "Expand circle description" })).toHaveCount(
      0,
    );

    await circle.navigateToSettings({ page: adminPage, section: "general" });

    await descriptionField.click();
    await descriptionField.fill(description);
    await expect(saveStatus).not.toHaveText("Saved");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await adminPage.reload({ waitUntil: "load" });
    await expect(descriptionField).toHaveValue(description);

    await circle.navigateTo({ page: adminPage });
    await expect(adminPage.getByRole("heading", { name: circle.name })).toBeVisible();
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

    await circle.navigateToSettings({ page: adminPage, section: "general" });

    await descriptionField.click();
    await descriptionField.fill("");
    await expect(saveStatus).toHaveText("Saving…");
    await expect(saveStatus).toHaveText("Saved");

    await adminPage.reload({ waitUntil: "load" });
    await expect(descriptionField).toBeEmpty();

    await circle.deleteCircle();
  });
});
