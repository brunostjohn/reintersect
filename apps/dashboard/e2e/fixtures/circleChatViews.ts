import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { CircleChatView } from "$e2e/fixtures/circleSurface";
import { expect, type Locator, type Page } from "@playwright/test";

type LoadedView = "board" | "table" | "files";

export const conversationsView = (page: Page) => page.locator("[data-circle-conversations]");

export const conversationRow = (page: Page, conversationId: string) =>
  conversationsView(page).locator(`[data-conversation-row="${conversationId}"]`);

export const conversationRowStatus = (row: Locator) => row.locator("[data-status-chip]");

export const conversationRowMenuButton = (row: Locator) =>
  row.locator("[data-conversation-row-menu]");

export const conversationsTabs = (page: Page) => page.locator("[data-conversations-tabs]");

export const conversationsStatusFilter = (page: Page) =>
  page.locator("[data-conversations-status-filter]");

export const conversationsPersonFilter = (page: Page) =>
  page.locator("[data-conversations-person-filter]");

export const conversationsEmptyState = (page: Page) => page.locator("[data-conversations-empty]");

export const loadedView = (page: Page, view: LoadedView) =>
  page.locator(`[data-circle-chat-view="${view}"][data-load-state]`);

export const expectViewLoaded = async (page: Page, view: LoadedView) => {
  await expect(loadedView(page, view)).toHaveAttribute("data-load-state", "ready", {
    timeout: 30_000,
  });
};

export const boardLane = (page: Page, phase: ConversationPhase) =>
  loadedView(page, "board").locator(`[data-board-lane="${phase}"]`);

interface BoardStatusLaneOptions {
  page: Page;
  phase: ConversationPhase;
  statusId: string;
}

export const boardStatusLane = ({ page, phase, statusId }: BoardStatusLaneOptions) =>
  loadedView(page, "board").locator(`[data-board-lane="${phase}:${statusId}"]`);

export const boardCard = (scope: Locator, conversationId: string) =>
  scope.locator(`[data-board-card][data-post-id="${conversationId}"]`);

export const tableRow = (page: Page, conversationId: string) =>
  loadedView(page, "table").locator(`[role="row"][data-post-id="${conversationId}"]`);

export const tableRowStatus = (row: Locator) => row.locator("[data-status-chip]");

export const filesList = (page: Page) => loadedView(page, "files").locator("[data-files-list]");

export const fileRowById = (page: Page, fileId: string) =>
  filesList(page).locator(`[data-file-row][data-file-id="${fileId}"]`);

export const fileRowOpenButton = (row: Locator) => row.locator("[data-file-open]");

export const filesTypePill = (page: Page, type: string) =>
  loadedView(page, "files").locator(`[data-files-types] [data-files-type="${type}"]`);

export const circleSidebarRow = (page: Page, circleId: string) =>
  page.locator(`[data-sidebar-activity="circle:${circleId}"]`);

export const circleSubNav = (row: Locator) => row.getByTestId("circleSubNav");

export const circleSubNavLink = (row: Locator, view: CircleChatView) =>
  circleSubNav(row).locator(`[data-circle-view="${view}"]`);

export const openCircleSubNav = async (row: Locator) => {
  const subNav = circleSubNav(row);
  const toggle = row.getByTestId("circleSubNavToggle");

  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded", { timeout: 2000 })) !== "true") {
      await row.hover();
      await toggle.click({ timeout: 2000 });
    }

    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 2000 });
    await expect(subNav).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  return subNav;
};
