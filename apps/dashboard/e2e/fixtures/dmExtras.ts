import { expect, type Locator, type Page } from "@playwright/test";
import { dmThread } from "$e2e/fixtures/messages";

export type DmContextSection =
  | "call"
  | "promises"
  | "waiting"
  | "decisions"
  | "agentChats"
  | "circles"
  | "memory";

export type DmPromiseChipState = "open" | "overdue" | "done" | "dropped";

export type DmMoveRequestState = "needsYou" | "unanswerable" | "waiting" | "moved" | "declined";

export const dmChat = (page: Page, partnerMemberId: string) =>
  page.locator(`[data-dm-chat="${partnerMemberId}"]`);

export const dmHeader = (page: Page) => page.getByTestId("dmPartner");

export const dmWaitingChip = (page: Page) => dmHeader(page).locator("[data-status-chip]");

export const dmContextToggle = (page: Page) => page.locator("[data-dm-context-toggle]");

export const dmContextPanel = (page: Page, partnerMemberId: string) =>
  page.locator(`[data-dm-context="${partnerMemberId}"]`);

interface OpenDmContextPanelOptions {
  page: Page;
  partnerMemberId: string;
}

export const openDmContextPanel = async ({ page, partnerMemberId }: OpenDmContextPanelOptions) => {
  const toggle = dmContextToggle(page);
  const panel = dmContextPanel(page, partnerMemberId);

  await expect(toggle).toBeVisible({ timeout: 30_000 });

  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();

  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toHaveAttribute("data-dm-context-state", "ready", { timeout: 30_000 });

  return panel;
};

export const dmContextSection = (panel: Locator, section: DmContextSection) =>
  panel.locator(`[data-dm-context-section="${section}"]`);

export const dmContextRows = (section: Locator) => section.locator("[data-dm-context-row]");

export const dmContextPromises = (panel: Locator, owner: "mine" | "theirs") =>
  panel.locator(`[data-dm-context-promise="${owner}"]`);

export const dmContextPromiseDue = (promise: Locator) =>
  promise.locator("[data-dm-context-promise-due]");

export const dmPromiseChip = (page: Page, promiseId: string) =>
  dmThread(page).locator(`[data-chat-promise="${promiseId}"]`);

export const expectDmPromiseChipState = async (chip: Locator, state: DmPromiseChipState) => {
  await expect(chip).toHaveAttribute("data-promise-state", state);
};

export const dmFollowUpMarker = (page: Page, followUpId: string) =>
  dmThread(page).locator(`[data-chat-follow-up="${followUpId}"]`);

export const dmAgreedCard = (page: Page) => page.locator("[data-dm-agreed]");

export const dmAgreedStatement = (page: Page) =>
  dmAgreedCard(page).locator("[data-dm-agreed-statement]");

export const dmUnreadDivider = (page: Page) => dmThread(page).locator("[data-chat-unread-divider]");

export const dmTypingStatus = (page: Page) =>
  page.locator("[data-chat-typing-slot]").locator('[aria-live="polite"]');

export const dmReplyJump = (message: Locator, repliedToMessageId: string) =>
  message.locator(`[data-chat-reply-jump="${repliedToMessageId}"]`);

export const dmMessageAttachments = (message: Locator) => message.locator("[data-chat-tray]");

export const dmMoveBar = (page: Page) => page.locator("[data-dm-move-bar]");

export const dmSelectableRows = (page: Page) => dmThread(page).locator("[data-chat-selectable]");

export const dmSelectedRows = (page: Page) => dmThread(page).locator("[data-chat-selected]");

export const dmMoveDialog = (page: Page) => page.locator("[data-dm-move-dialog]");

export const dmMoveRequestRow = (page: Page, moveRequestId: string) =>
  dmThread(page).locator(`[data-chat-call="${moveRequestId}"]`);

export const expectDmMoveRequestState = async (row: Locator, state: DmMoveRequestState) => {
  if (state === "moved" || state === "declined") {
    await expect(row.locator("[data-move-request-resolved]")).toHaveAttribute(
      "data-move-request-resolved",
      state,
    );
    return;
  }

  await expect(row.locator("[data-move-request-state]")).toHaveAttribute(
    "data-move-request-state",
    state,
  );
};

export const dmMoveLink = (page: Page, moveRequestId: string) =>
  dmThread(page).locator(`[data-chat-move-link="${moveRequestId}"]`);

export const incomingCallSheet = (page: Page) => page.locator("[data-incoming-call]");

export const paletteDmResult = (page: Page, messageId: string) =>
  page.locator(`[data-result-kind="directMessage"][data-value="directMessage:${messageId}"]`);
