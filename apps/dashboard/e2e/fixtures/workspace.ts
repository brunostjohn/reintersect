import { expect, type Page } from "@playwright/test";
import { waitForCircleSidebar } from "$e2e/fixtures/circles";
import { shortId } from "$e2e/fixtures/shortId";

/**
 * Opens the org picker dropdown in the sidebar header.
 */
export const openOrgPicker = async (page: Page) => {
  const trigger = page.getByRole("button", { name: "Switch workspace" });
  await expect(trigger).toBeVisible();
  await trigger.click();
};

interface CreateWorkspaceFromPickerOptions {
  page: Page;
  name?: string;
}

/**
 * Creates a new workspace via the OrgPickerHeader "Create new workspace" dialog.
 * Opens the org picker, clicks "Create new workspace", fills the name, and submits.
 * After submission, the user is redirected to the new trial workspace.
 */
export const createWorkspaceFromPicker = async ({
  page,
  name = `E2E Workspace ${shortId()}`,
}: CreateWorkspaceFromPickerOptions) => {
  await openOrgPicker(page);

  const createItem = page.getByRole("menuitem", { name: "Create new workspace" });
  await expect(createItem).toBeVisible();
  await createItem.click();

  const dialog = page.getByRole("dialog", { name: "Create new workspace" });
  await expect(dialog).toBeVisible();

  const nameInput = dialog.getByLabel("Your workspace's name");
  await expect(nameInput).toBeVisible();
  await nameInput.fill(name);

  const continueButton = dialog.getByRole("button", { name: "Continue" });
  await expect(continueButton).toBeEnabled();
  await continueButton.click();

  return { name };
};

/**
 * Switches to a different workspace via the OrgPickerHeader dropdown.
 * Waits for navigation and Zero queries to settle.
 */
export const switchWorkspace = async (page: Page, workspaceName: string) => {
  const orgItem = page.getByRole("menuitem").filter({ hasText: workspaceName });

  // The membership may have been created directly via Prisma — retry opening the
  // picker until Zero syncs it (the dropdown re-renders from a live query).
  await expect(async () => {
    const trigger = page.getByRole("button", { name: "Switch workspace" });
    if ((await trigger.getAttribute("aria-expanded")) !== "true") {
      await trigger.click();
    }
    await expect(orgItem).toBeVisible();
  }).toPass({ timeout: 15_000 });

  await orgItem.click();

  await page.waitForURL("/");
  await waitForCircleSidebar(page);
};

/**
 * Returns the name of the currently active workspace shown in the sidebar header.
 */
export const getCurrentWorkspaceName = (page: Page) =>
  page.getByRole("button", { name: "Switch workspace" }).locator("p.font-medium");
