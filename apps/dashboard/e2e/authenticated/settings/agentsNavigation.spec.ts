import { expect } from "@playwright/test";
import { test } from "$e2e/fixtures";

const legacyConnectorRedirects = [
  { from: "/settings/workspace/connectors", to: "/settings/workspace/agents/connectors" },
  { from: "/settings/workspace/connectors/add", to: "/settings/workspace/agents/connectors/add" },
  { from: "/settings/agents/connections", to: "/settings/agents/connectors" },
  { from: "/settings/agents/connections/add", to: "/settings/agents/connectors/add" },
  {
    from: "/settings/agents/connections?toolkit=github",
    to: "/settings/agents/connectors?toolkit=github",
  },
];

test.describe("Settings: Agents navigation", () => {
  test("the agents overview links to connectors and environment variables", async ({
    adminPage: page,
  }) => {
    await page.goto("/settings/agents");
    await expect(page.getByRole("heading", { name: "Agents", level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Environment variables" }).click();
    await expect(page).toHaveURL("/settings/agents/env-vars");

    await page.goBack();
    await expect(page).toHaveURL("/settings/agents");

    await page.getByRole("link", { name: "Connectors" }).click();
    await expect(page).toHaveURL("/settings/agents/connectors");

    await page.goto("/settings/workspace/agents");
    await expect(page.getByRole("heading", { name: "Agents", level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Environment variables" }).click();
    await expect(page).toHaveURL("/settings/workspace/agents/env-vars");

    await page.goBack();
    await expect(page).toHaveURL("/settings/workspace/agents");

    await page.getByRole("link", { name: "Connectors" }).click();
    await expect(page).toHaveURL("/settings/workspace/agents/connectors");
  });

  test("legacy connector routes redirect", async ({ adminPage: page }) => {
    for (const { from, to } of legacyConnectorRedirects) {
      await page.goto(from);
      await expect(page).toHaveURL(to);
    }
  });
});
