import { expect } from "@playwright/test";
import { awaitServerMutations } from "$e2e/fixtures";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import { agentTest, createTitledConversation, NO_SANDBOX_BODY } from "./helpers";

const test = agentTest;

test.describe("conversation panel on a phone", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "phone forks are chromium-only");

  test("opens a terminal in the drawer from the global bar", async ({
    adminPage,
    browser,
    workspaceActors,
  }) => {
    test.slow();
    const { conversationId, title } = await createTitledConversation({
      page: adminPage,
      prompt: "Echo the phone panel prompt",
      titlePrefix: "Phone panel",
    });

    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      await page.goto(`/agents/${conversationId}`, { waitUntil: "load" });

      const drawer = page.getByRole("dialog", { name: title });

      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByRole("button", { name: "Toggle panel" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(drawer).toHaveCount(0);

      await page.getByRole("button", { name: "New tab" }).click();
      await page
        .getByRole("dialog", { name: "New tab" })
        .getByRole("button", { name: "Terminal" })
        .click();

      await expect(drawer).toBeVisible();

      const tabs = drawer.getByRole("tablist", { name: "Panel tabs" }).getByRole("tab");
      await expect(tabs).toHaveText(["Terminal"]);

      const tabPanel = drawer.getByRole("tabpanel");
      await expect(tabPanel.getByText("No sandbox yet")).toBeVisible();
      await expect(tabPanel.getByText(NO_SANDBOX_BODY)).toBeVisible();
      await expect(page.getByRole("toolbar", { name: "Terminal keys" })).toHaveCount(0);

      await tabs.first().click({ button: "right" });

      const tabActions = page.getByRole("dialog", { name: "Tab actions" });
      await expect(tabActions.getByRole("button", { name: "Move left" })).toBeDisabled();
      await expect(tabActions.getByRole("button", { name: "Move right" })).toBeDisabled();

      await page.keyboard.press("Escape");
      await expect(tabActions).toHaveCount(0);
      await expect(drawer).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await awaitServerMutations(page);
    } finally {
      await context.close();
    }
  });
});
