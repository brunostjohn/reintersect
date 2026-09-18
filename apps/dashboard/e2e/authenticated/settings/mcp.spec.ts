import { expect, type Locator, type Page } from "@playwright/test";
import { isolatedTest } from "$e2e/fixtures";

const test = isolatedTest;

const openMcpSettings = async (page: Page) => {
  await page.goto("/settings/mcp", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "MCP", exact: true })).toBeVisible();
};

const pluginCard = (page: Page) => page.getByRole("region", { name: "Coding agents" });

const clientsCard = (page: Page) => page.getByRole("region", { name: "MCP clients" });

const openPanel = (card: Locator) => card.getByRole("tabpanel");

const serverUrlFrom = async (card: Locator) => {
  const url = await openPanel(card)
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

  test("leads with the plugin and opens on Claude Code", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    const card = pluginCard(adminPage);

    await expect(card.getByRole("tab", { name: "Claude Code", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(
      openPanel(card).getByText("claude plugin install reintersect@reintersect"),
    ).toBeVisible();
    await expect(openPanel(card).getByText("/reintersect:login", { exact: true })).toBeVisible();
  });

  test("gives every coding agent its own install steps", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    const card = pluginCard(adminPage);

    await card.getByRole("tab", { name: "Codex", exact: true }).click();
    await expect(
      openPanel(card).getByText("codex plugin add reintersect@reintersect"),
    ).toBeVisible();

    await card.getByRole("tab", { name: "Cursor", exact: true }).click();
    await expect(
      openPanel(card).getByText("cursor-agent plugin install reintersect@reintersect"),
    ).toBeVisible();

    await card.getByRole("tab", { name: "OpenCode", exact: true }).click();
    await expect(openPanel(card).getByText('"@reintersect/opencode"')).toBeVisible();
    await expect(openPanel(card).getByText("/reintersect-login", { exact: true })).toBeVisible();
  });

  test("opens the MCP clients card on Claude and shows this stack's server URL", async ({
    adminPage,
  }) => {
    await openMcpSettings(adminPage);

    const card = clientsCard(adminPage);

    await expect(card.getByRole("tab", { name: "Claude", exact: true })).toHaveAttribute(
      "data-state",
      "active",
    );
    await expect(openPanel(card).getByText("Add a custom connector")).toBeVisible();
    await expect(openPanel(card).getByText(/^https?:\/\/\S+\/mcp$/)).toBeVisible();
  });

  test("threads the same server URL through every client's instructions", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    const card = clientsCard(adminPage);
    const serverUrl = await serverUrlFrom(card);

    await card.getByRole("tab", { name: "ChatGPT", exact: true }).click();
    await expect(openPanel(card).getByText(serverUrl)).toBeVisible();

    await card.getByRole("tab", { name: "Other", exact: true }).click();
    await expect(openPanel(card).getByText("Use Streamable HTTP")).toBeVisible();
    await expect(openPanel(card).getByText(serverUrl)).toBeVisible();
  });

  test("offers a copy control beside each snippet", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    await expect(
      openPanel(pluginCard(adminPage)).getByLabel("Copy the install commands"),
    ).toBeVisible();
    await expect(openPanel(clientsCard(adminPage)).getByLabel("Copy the server URL")).toBeVisible();
  });

  test("tells a workspace with no clients how to get started", async ({ adminPage }) => {
    await openMcpSettings(adminPage);

    await expect(adminPage.getByTestId("mcp-connections-empty")).toBeVisible();
    await expect(adminPage.getByText("No clients connected yet")).toBeVisible();
  });
});
