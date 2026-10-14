import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { openSettings } from "$e2e/fixtures";
import { openCircleChat, circleChatTest as test } from "$e2e/fixtures/circleChat";
import { circleChatShell, waitForAppStartup } from "$e2e/fixtures/circleSurface";

type SidebarLayer = "app" | "settings";

const NEW_TAB_TIMEOUT_MS = 30_000;

const sidebarLayer = (page: Page, layer: SidebarLayer) =>
  page.locator(`[data-sidebar-swap-layer="${layer}"]`);

const backToApp = (page: Page) =>
  sidebarLayer(page, "settings").getByRole("button", { name: "Back to app", exact: true });

test.describe("Settings from a circle chat", () => {
  test("Cmd or Ctrl click on Settings opens it in a new tab and leaves the chat as it was", async ({
    adminPage,
    chatCircle,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle });

    const opened = adminPage.context().waitForEvent("page");
    await adminPage
      .getByRole("link", { name: "Settings", exact: true })
      .click({ modifiers: ["ControlOrMeta"] });
    const settingsTab = await opened;

    await expect(settingsTab).toHaveURL("/settings", { timeout: NEW_TAB_TIMEOUT_MS });
    await waitForAppStartup(settingsTab);
    await expect(sidebarLayer(settingsTab, "settings")).toBeVisible();
    await expect(backToApp(settingsTab)).toBeVisible();

    await expect(adminPage).toHaveURL(chatCircle.url);
    await expect(circleChatShell(adminPage, "chat")).toBeVisible();
    await expect(sidebarLayer(adminPage, "app")).toBeVisible();
    await expect(sidebarLayer(adminPage, "settings")).toHaveCSS("content-visibility", "hidden");

    await settingsTab.close();
  });

  test("a plain click swaps the sidebar to settings and Back to app returns to the circle", async ({
    adminPage,
    chatCircle,
  }) => {
    await openCircleChat({ page: adminPage, circle: chatCircle });
    await openSettings(adminPage);

    await backToApp(adminPage).click();

    await expect(adminPage).toHaveURL(chatCircle.url);
    await expect(circleChatShell(adminPage, "chat")).toBeVisible();
    await expect(sidebarLayer(adminPage, "app")).toBeVisible();
    await expect(sidebarLayer(adminPage, "settings")).toHaveCSS("content-visibility", "hidden");
  });
});
