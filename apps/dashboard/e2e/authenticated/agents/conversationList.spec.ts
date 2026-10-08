import { expect, type Locator, type Page } from "@playwright/test";
import { restoreSeededRunningConversations, seededTest as test } from "$e2e/fixtures";
import { AGENT_CONVERSATIONS_URL } from "$e2e/fixtures/virtualLists";
import { titlePattern } from "./helpers";

const EMOJI_TITLE = "🚀 اختبار الاتجاه — mixed direction and graphemes 🧪";
const LONG_TITLE_PREFIX = "Trace why the virtualizer drifts after a park,";
const RESPONDING_TITLE = "Responding — spinner and a suppressed unread dot";
const READ_TITLE = "Read — you have already seen this reply";
const FAILED_TITLE = "Failed — last response did not finish";
const RESPONDING_FAILED_TITLE = "Responding and failed — the spinner must win";
const DELETED_LIST_STATE_TITLE = "Soft deleted — must never appear in the list";
const DELETED_LOADTEST_TITLE = "Summarise yesterday's incident thread (33)";

const conversationRows = (page: Page) => page.getByTestId("agentConversationRow");

const rowWithTitle = (page: Page, title: string) =>
  conversationRows(page).filter({ hasText: title }).first();

const filterButton = (page: Page, name: RegExp | string) =>
  page.locator('fieldset[aria-label="Filter conversations"]').getByRole("button", { name });

const scrollListTop = (page: Page) =>
  page.evaluate(() => {
    const main = document.getElementById("main-content");
    if (!main) throw new Error("main-content missing");
    main.scrollTop = 0;
  });

const scrollListUntilVisible = async (page: Page, target: Locator) => {
  await scrollListTop(page);

  for (const _ of Array.from({ length: 14 }).keys()) {
    if (await target.isVisible()) return;

    await page.evaluate(() => {
      const main = document.getElementById("main-content");
      if (!main) throw new Error("main-content missing");
      main.scrollTop += 600;
    });
    await page.waitForTimeout(250);
  }

  await expect(target).toBeVisible();
};

test.describe("seeded agent conversation list", () => {
  test.beforeEach(async () => {
    await restoreSeededRunningConversations();
  });

  test("renders seeded rows with day groups and hides deleted and child rows", async ({
    adminPage,
  }) => {
    await adminPage.goto(AGENT_CONVERSATIONS_URL, { waitUntil: "load" });

    await expect(adminPage.getByRole("heading", { name: "Agents" })).toBeVisible();
    await expect(conversationRows(adminPage).first()).toBeVisible({ timeout: 15_000 });
    expect(await conversationRows(adminPage).count()).toBeGreaterThan(0);

    await expect(rowWithTitle(adminPage, LONG_TITLE_PREFIX)).toBeVisible();
    await expect(adminPage.getByText(/January \d+, 2026/).first()).toBeVisible();

    await scrollListUntilVisible(adminPage, rowWithTitle(adminPage, EMOJI_TITLE));

    await expect(adminPage.getByText(DELETED_LOADTEST_TITLE)).toHaveCount(0);
    await expect(adminPage.getByText(DELETED_LIST_STATE_TITLE)).toHaveCount(0);
    await expect(adminPage.getByText("must stay out of the list")).toHaveCount(0);
    await expect(adminPage.getByText("hidden from the list")).toHaveCount(0);
  });

  test("filters running and failed conversations from the segmented control", async ({
    adminPage,
  }) => {
    await adminPage.goto(AGENT_CONVERSATIONS_URL, { waitUntil: "load" });
    await expect(conversationRows(adminPage).first()).toBeVisible({ timeout: 15_000 });

    const allButton = filterButton(adminPage, "All");
    const runningButton = filterButton(adminPage, /^Running/);
    const failedButton = filterButton(adminPage, /^Failed/);

    await expect(allButton).toHaveAttribute("aria-pressed", "true");

    await runningButton.click();
    await expect(runningButton).toHaveAttribute("aria-pressed", "true");
    await expect(allButton).toHaveAttribute("aria-pressed", "false");
    await expect(adminPage).toHaveURL(/filter=running/);
    await scrollListUntilVisible(adminPage, rowWithTitle(adminPage, RESPONDING_TITLE));
    await expect(conversationRows(adminPage).filter({ hasText: READ_TITLE })).toHaveCount(0);

    await failedButton.click();
    await expect(failedButton).toHaveAttribute("aria-pressed", "true");
    await expect(adminPage).toHaveURL(/filter=failed/);
    await scrollListUntilVisible(adminPage, rowWithTitle(adminPage, FAILED_TITLE));
    await scrollListUntilVisible(adminPage, rowWithTitle(adminPage, RESPONDING_FAILED_TITLE));

    await allButton.click();
    await expect(allButton).toHaveAttribute("aria-pressed", "true");
    await expect(adminPage).not.toHaveURL(/filter=/);
    await expect(conversationRows(adminPage).first()).toBeVisible();
  });

  test("applies the failed filter from the URL on boot", async ({ adminPage }) => {
    await adminPage.goto(`${AGENT_CONVERSATIONS_URL}?filter=failed`, { waitUntil: "load" });

    await expect(filterButton(adminPage, /^Failed/)).toHaveAttribute("aria-pressed", "true");
    await expect(filterButton(adminPage, "All")).toHaveAttribute("aria-pressed", "false");
    await scrollListUntilVisible(adminPage, rowWithTitle(adminPage, FAILED_TITLE));
  });

  test("shows the not-found state for an unknown conversation", async ({ adminPage }) => {
    await adminPage.goto("/agents/e2enosuchconversation", { waitUntil: "load" });

    await expect(adminPage.getByTestId("agentConversationNotFound")).toBeVisible({
      timeout: 15_000,
    });
    await expect(adminPage.getByText("Conversation not found")).toBeVisible();
    await expect(adminPage).toHaveTitle(titlePattern("Not found"));
  });
});
