import { expect, type Page } from "@playwright/test";

export const sendMessage = async ({ page, content }: { page: Page; content: string }) => {
  const editor = page.locator("[contenteditable=true]");
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await editor.click();
  await editor.fill(content);
  await page.keyboard.press("Enter");

  await expect(page.getByText(content)).toBeVisible({ timeout: 15_000 });

  return { content };
};

export const navigateToPerson = async ({
  page,
  personName,
}: {
  page: Page;
  personName: string;
}) => {
  await page.goto("/", { waitUntil: "load" });
  await expect(page).toHaveURL("/");

  const personButton = page.getByTestId("personButton").filter({ hasText: personName }).first();
  await expect(personButton).toBeVisible({ timeout: 15_000 });
  await personButton.click();

  await expect(page).toHaveURL(/\/people\/.+/);
};

export const waitForPeopleSidebar = async (page: Page) => {
  await expect(page.getByTestId("peopleSidebar")).toBeVisible({ timeout: 15_000 });
};
