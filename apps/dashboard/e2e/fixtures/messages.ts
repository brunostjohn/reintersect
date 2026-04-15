import { expect, type Page } from "@playwright/test";
import { fillEditor } from "./tiptap";

export const sendMessage = async ({ page, content }: { page: Page; content: string }) => {
  await fillEditor({ locator: page.locator("body"), text: content });

  const sendButton = page.getByTestId("sendMessageButton");
  await expect(sendButton).toBeEnabled();
  await sendButton.click();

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
