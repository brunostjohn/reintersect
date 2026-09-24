import { expect, type Locator, type Page } from "@playwright/test";
import { awaitServerMutations } from "$e2e/fixtures";
import { agentTest, createTitledConversation, NO_SANDBOX_BODY } from "./helpers";

const test = agentTest;

const openTitledConversation = async (page: Page, prompt: string) => {
  const { conversationId, title } = await createTitledConversation({
    page,
    prompt,
    titlePrefix: "Panel check",
  });

  await page.goto(`/agents/${conversationId}`, { waitUntil: "load" });

  return title;
};

const conversationTopbar = (page: Page) => page.locator("svelte=ConversationTopbar").first();

const conversationPanel = (page: Page) =>
  page.getByRole("complementary", { name: "Conversation panel" });

const panelTabs = (page: Page) =>
  conversationPanel(page).getByRole("tablist", { name: "Panel tabs" }).getByRole("tab");

const panelTab = (page: Page, title: string) =>
  panelTabs(page).filter({ has: page.getByTitle(title, { exact: true }) });

const openTerminalFrom = async (page: Page, scope: Locator) => {
  await scope.getByRole("button", { name: "New tab" }).click();
  await page.getByRole("menuitem", { name: "Terminal" }).click();
};

test.describe("conversation panel", () => {
  test("starts closed, keeps its state across reloads, and remembers it per conversation", async ({
    adminPage: page,
  }) => {
    test.slow();
    const first = await openTitledConversation(page, "Echo the panel prompt");

    const topbar = conversationTopbar(page);
    const toggle = page.getByRole("button", { name: "Toggle panel" });
    const panel = conversationPanel(page);

    await expect(topbar.getByRole("heading", { level: 1, name: first })).toBeVisible({
      timeout: 15_000,
    });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(panel).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toBeVisible();

    await openTerminalFrom(page, panel);
    await expect(panelTabs(page)).toHaveText(["Terminal"]);
    await expect(panelTab(page, "Terminal")).toHaveAttribute("aria-selected", "true");

    const tabPanel = panel.getByRole("tabpanel");
    await expect(tabPanel.getByText("No sandbox yet")).toBeVisible();
    await expect(tabPanel.getByText(NO_SANDBOX_BODY)).toBeVisible();

    await panelTab(page, "Terminal").getByRole("button", { name: "Close Terminal" }).click();
    await expect(panelTabs(page)).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /Terminal/ })).toBeVisible();
    await awaitServerMutations(page);

    await page.reload({ waitUntil: "load" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: /Terminal/ })).toBeVisible();
    await expect(panelTabs(page)).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(panel).toBeHidden();

    await page.reload({ waitUntil: "load" });
    await expect(topbar.getByRole("heading", { level: 1, name: first })).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(panel).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toBeVisible();

    const second = await openTitledConversation(page, "Echo the second panel prompt");

    await expect(topbar.getByRole("heading", { level: 1, name: second })).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(panel).toBeHidden();

    await page.getByRole("link", { name: first }).click();
    await expect(topbar.getByRole("heading", { level: 1, name: first })).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(panel).toBeVisible();
    expect(await page.locator("[data-pane-animating]").count()).toBe(0);
    await awaitServerMutations(page);
  });

  test("moves a tab left from its context menu and keeps the order after a reload", async ({
    adminPage: page,
  }) => {
    test.slow();
    await openTitledConversation(page, "Echo the tab order prompt");

    const panel = conversationPanel(page);

    await page.getByRole("button", { name: "Toggle panel" }).click();
    await expect(panel).toBeVisible();

    await openTerminalFrom(page, panel);
    await expect(panelTabs(page)).toHaveText(["Terminal"]);

    await openTerminalFrom(page, panel);
    await expect(panelTabs(page)).toHaveText(["Terminal", "Terminal 2"]);
    await expect(panelTab(page, "Terminal 2")).toHaveAttribute("aria-selected", "true");

    await panelTab(page, "Terminal 2").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move left" }).click();
    await expect(panelTabs(page)).toHaveText(["Terminal 2", "Terminal"]);

    await panelTab(page, "Terminal 2").click({ button: "right" });
    const moveLeft = page.getByRole("menuitem", { name: "Move left" });
    await expect(moveLeft).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
    await expect(moveLeft).toHaveCount(0);
    await awaitServerMutations(page);

    await page.reload({ waitUntil: "load" });
    await expect(panelTabs(page)).toHaveText(["Terminal 2", "Terminal"]);
  });
});
