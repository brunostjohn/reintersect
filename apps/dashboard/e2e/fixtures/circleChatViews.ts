import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { CircleChatView } from "$e2e/fixtures/circleSurface";
import { expect, type Locator, type Page } from "@playwright/test";
import { sidebarCircleButton } from "$e2e/fixtures/circlesAll";

type LoadedView = "board" | "table";

export const conversationsView = (page: Page) => page.locator("[data-circle-conversations]");

export const conversationsScroll = (page: Page) =>
  conversationsView(page).locator("[data-conversations-scroll]");

export const conversationsDisplay = (page: Page) =>
  conversationsView(page).locator("[data-conversations-display]");

export const selectConversationsDisplay = async (
  page: Page,
  display: "list" | "table" | "board",
) => {
  await conversationsDisplay(page).click();
  const label = { list: "List", table: "Table", board: "Board" }[display];
  await page.getByRole("menuitemradio", { name: label, exact: true }).click();
  await expect(conversationsView(page)).toHaveAttribute("data-conversations-layout", display);
};

export const conversationRow = (page: Page, conversationId: string) =>
  conversationsView(page).locator(`[data-conversation-row="${conversationId}"]`);

export const conversationRowStatus = (row: Locator) => row.locator("[data-status-chip]");

export const unengagedToggle = (page: Page) =>
  conversationsView(page).locator("[data-conversations-unengaged]");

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

export const circleSidebarRow = (page: Page, circleId: string) =>
  page.locator(`[data-sidebar-activity="circle:${circleId}"]`);

export const circleSubNav = (row: Locator) => row.getByTestId("circleSubNav");

export const circleSubNavLink = (row: Locator, view: CircleChatView) =>
  circleSubNav(row).locator(`[data-circle-view="${view}"]`);

export const openCircleSubNav = async (row: Locator) => {
  const subNav = circleSubNav(row);
  const button = sidebarCircleButton(row);

  await expect(button).toBeVisible();
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();

  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(subNav).toBeVisible();

  return subNav;
};
