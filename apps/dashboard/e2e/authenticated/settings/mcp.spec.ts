import { expect, type Page } from "@playwright/test";
import { isolatedTest } from "$e2e/fixtures";

const test = isolatedTest;

const openMcpSettings = async (page: Page) => {
  await page.goto("/settings/mcp", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "MCP", exact: true })).toBeVisible();
};

const openPanel = (page: Page) => page.getByRole("tabpanel");

const serverUrlFrom = async (page: Page) => {
  const url = await openPanel(page)
    .getByText(/^https?:\/\/\S+\/mcp$/)
    .innerText();

  return url.trim();
};

test.describe("MCP settings page", () => {
  test("is reachable from the settings sidebar", async ({ adminPage }) => {
    await adminPage.goto("/settings/preferences", { waitUntil: "load" });
    await adminPage.getByRole("link", { name: "MCP", exact: true }).click();

    await expect(adminPage).toHaveURL("/settings/mcp");
    await expect(adminPage.getByRole("heading", { name: "MCP", exact: true })).toBeVisible();
  });

  test("opens on Claude and shows this stack's server URL", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    await expect(adminPage.getByRole("tab", { name: "Claude", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(openPanel(adminPage).getByText("Add a custom connector")).toBeVisible();
    await expect(openPanel(adminPage).getByText(/^https?:\/\/\S+\/mcp$/)).toBeVisible();
  });

  test("threads the same server URL through every client's instructions", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    const serverUrl = await serverUrlFrom(adminPage);

    await adminPage.getByRole("tab", { name: "Claude Code", exact: true }).click();
    await expect(
      openPanel(adminPage).getByText(`claude mcp add --transport http reintersect ${serverUrl}`),
    ).toBeVisible();

    await adminPage.getByRole("tab", { name: "Cursor", exact: true }).click();
    await expect(openPanel(adminPage).getByText('"mcpServers"')).toBeVisible();
    await expect(openPanel(adminPage).getByText(serverUrl)).toBeVisible();

    await adminPage.getByRole("tab", { name: "Other", exact: true }).click();
    await expect(openPanel(adminPage).getByText("Use Streamable HTTP")).toBeVisible();
  });

  test("offers a copy control beside each snippet", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    await expect(openPanel(adminPage).getByLabel("Copy the server URL")).toBeVisible();
  });

  test("tells a workspace with no clients how to get started", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    await expect(adminPage.getByTestId("mcp-connections-empty")).toBeVisible();
    await expect(adminPage.getByText("No clients connected yet")).toBeVisible();
  });
});
