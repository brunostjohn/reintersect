import { expect, type Page } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import {
  emptyStoppedAssistantMessage,
  getConversationQueueState,
  getQueuedMessages,
} from "$e2e/fixtures/agentQueue";
import { isPhoneViewport, PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentComposerInput,
  agentTest,
  conversationIdFromPage,
  conversationRows,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

test.describe.configure({ mode: "default" });

const queuePanel = (page: Page) => page.getByTestId("agentQueuePanel");

const queuedMessages = (page: Page) => page.getByTestId("agentQueuedMessage");

const queuePausedHint = (page: Page) => page.getByTestId("agentQueuePaused");

const queueMessageButton = (page: Page) =>
  page.getByRole("button", { name: "Queue message", exact: true });

const transcript = (page: Page) => page.getByRole("log");

const queuedSectionToggle = (page: Page) => page.getByRole("button", { name: /Queued$/ });

const dragAnnouncement = (page: Page) => page.locator("[aria-live]").filter({ hasText: "grabbed" });

const KEYBOARD_DRAG_LEAD = "Hold my place";

const startSlowTurn = async (page: Page) => {
  await openAgentComposer(page);
  await pickAgentModel(page, "Fixture: Slow stream");

  await sendAgentPrompt(page, `Long haul ${shortId()}`);
  await expect(page).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
  await expect(stopGeneratingButton(page)).toBeVisible({ timeout: 30_000 });

  return conversationIdFromPage(page);
};

const queueDuringTurn = async (page: Page, text: string) => {
  const input = agentComposerInput(page);
  await input.click();
  await input.pressSequentially(text);
  await expect(queueMessageButton(page)).toBeVisible();

  if (isPhoneViewport(page)) {
    await queueMessageButton(page).click();
    return;
  }

  await input.press("Enter");
};

const queuedRow = (page: Page, text: string) => queuedMessages(page).filter({ hasText: text });

const expectStreamReleased = (conversationId: string) =>
  expect
    .poll(async () => (await getConversationQueueState(conversationId)).ongoingStreamId, {
      timeout: 60_000,
    })
    .toBeNull();

test.describe("agent message queue", () => {
  test("holds a message typed during a turn and delivers it once that turn ends", async ({
    adminPage,
  }) => {
    test.setTimeout(180_000);

    const conversationId = await startSlowTurn(adminPage);
    const queuedPrompt = `Queued follow up ${shortId()}`;
    await queueDuringTurn(adminPage, queuedPrompt);

    await expect(queuePanel(adminPage)).toBeVisible();
    await expect(queuedMessages(adminPage)).toHaveCount(1);
    await expect(queuedMessages(adminPage)).toContainText(queuedPrompt);
    await expect(agentComposerInput(adminPage)).toHaveText("");

    await awaitServerMutations(adminPage);
    await expect
      .poll(async () =>
        (await getQueuedMessages(conversationId)).map(({ kind, status }) => ({ kind, status })),
      )
      .toEqual([{ kind: "Queued", status: "Pending" }]);

    await expect
      .poll(async () => (await getQueuedMessages(conversationId))[0]?.status, { timeout: 120_000 })
      .toBe("Consumed");

    await expect(queuedMessages(adminPage)).toHaveCount(0);
    await expect(transcript(adminPage).getByText(queuedPrompt)).toBeVisible({ timeout: 30_000 });
    await expect(conversationRows(adminPage)).toHaveCount(4, { timeout: 30_000 });

    if (await stopGeneratingButton(adminPage).isVisible()) {
      await stopGeneratingButton(adminPage).click();
    }

    await expectStreamReleased(conversationId);
  });

  test("removes a queued message from the panel and the queue itself", async ({ adminPage }) => {
    test.setTimeout(180_000);

    const conversationId = await startSlowTurn(adminPage);
    const queuedPrompt = `Discard me ${shortId()}`;
    await queueDuringTurn(adminPage, queuedPrompt);

    const row = queuedRow(adminPage, queuedPrompt);
    await expect(row).toHaveCount(1);
    await row.hover();
    await row.getByRole("button", { name: "Remove from queue", exact: true }).click();

    await expect(queuedMessages(adminPage)).toHaveCount(0);
    await awaitServerMutations(adminPage);
    await expect.poll(() => getQueuedMessages(conversationId)).toEqual([]);

    await stopGeneratingButton(adminPage).click();
    await expectStreamReleased(conversationId);
  });

  test("sends a queued message straight into the transcript while the turn runs", async ({
    adminPage,
  }) => {
    test.setTimeout(180_000);

    const conversationId = await startSlowTurn(adminPage);
    const queuedPrompt = `Jump the queue ${shortId()}`;
    await queueDuringTurn(adminPage, queuedPrompt);

    const row = queuedRow(adminPage, queuedPrompt);
    await expect(row).toHaveCount(1);
    await row.hover();
    await row.getByRole("button", { name: "Send now", exact: true }).click();

    await expect(queuedMessages(adminPage)).toHaveCount(0);
    await expect(transcript(adminPage).getByText(queuedPrompt)).toBeVisible({ timeout: 30_000 });
    await expect(conversationRows(adminPage)).toHaveCount(3);
    await expect(stopGeneratingButton(adminPage)).toBeVisible();

    await awaitServerMutations(adminPage);
    await expect
      .poll(async () => (await getQueuedMessages(conversationId)).map(({ kind }) => kind))
      .toEqual(["Steer"]);

    await stopGeneratingButton(adminPage).click();
    await expectStreamReleased(conversationId);
  });

  test("pauses the queue when a turn is stopped and drains it once a reply lands", async ({
    adminPage,
  }) => {
    test.setTimeout(180_000);

    const conversationId = await startSlowTurn(adminPage);
    const queuedPrompt = `Waiting in line ${shortId()}`;
    await queueDuringTurn(adminPage, queuedPrompt);
    await expect(queuedMessages(adminPage)).toHaveCount(1);

    await stopGeneratingButton(adminPage).click();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await getConversationQueueState(conversationId)).queuePausedAt, {
        timeout: 60_000,
      })
      .not.toBeNull();

    await expect(queuePausedHint(adminPage)).toBeVisible();
    await expect(queuePausedHint(adminPage)).toContainText("Queue paused. Resume to keep sending.");

    await expectStreamReleased(conversationId);
    await emptyStoppedAssistantMessage(conversationId);
    await pickAgentModel(adminPage, "Fixture: Echo");

    const resumePrompt = `Nudge the queue ${shortId()}`;
    await sendAgentPrompt(adminPage, resumePrompt);
    await expect(adminPage.locator("blockquote").getByText(resumePrompt)).toBeVisible({
      timeout: 30_000,
    });

    await expect
      .poll(async () => (await getQueuedMessages(conversationId))[0]?.status, { timeout: 60_000 })
      .toBe("Consumed");
    await expect(queuedMessages(adminPage)).toHaveCount(0);
    await expect(queuePausedHint(adminPage)).toHaveCount(0);
  });

  test("a phone queue scrolls past its overflow", async ({ browser, workspaceActors }) => {
    test.setTimeout(180_000);

    const context = await browser.newContext({
      ...PHONE_CONTEXT_OPTIONS,
      storageState: workspaceActors.adminStorageState,
    });
    const page = await context.newPage();

    try {
      const conversationId = await startSlowTurn(page);

      for (const index of Array.from({ length: 6 }).keys()) {
        await queueDuringTurn(page, `Phone queue ${index + 1} ${shortId()}`);
      }

      await expect(queuePanel(page)).toBeVisible();
      await queuedSectionToggle(page).click();
      await expect(queuedMessages(page)).toHaveCount(6);
      await awaitServerMutations(page);

      const firstRow = queuedMessages(page).first();
      await expect(firstRow.locator("[data-drag-handle]")).toBeVisible();

      const surface = await firstRow.evaluate((row) => {
        const scrolls = (node: HTMLElement) => {
          const { overflowY } = getComputedStyle(node);

          return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
        };
        const nearestScroller = (node: HTMLElement | null): HTMLElement | null =>
          node === null || scrolls(node) ? node : nearestScroller(node.parentElement);

        const handle = row.querySelector("[data-drag-handle]");
        const scroller = nearestScroller(row.parentElement);

        if (handle === null) throw new Error("Queued row is missing its drag handle");
        if (scroller === null) throw new Error("Queued row has no scrollable ancestor");

        const measured = {
          rowTouchAction: getComputedStyle(row).touchAction,
          handleTouchAction: getComputedStyle(handle).touchAction,
          scrollHeight: scroller.scrollHeight,
          clientHeight: scroller.clientHeight,
        };

        scroller.scrollTop = scroller.scrollHeight;

        return measured;
      });

      expect(surface.rowTouchAction).toBe("pan-y");
      expect(surface.handleTouchAction).toBe("none");
      expect(surface.scrollHeight).toBeGreaterThan(surface.clientHeight);

      await expect(queuedMessages(page).nth(5)).toBeInViewport();

      await stopGeneratingButton(page).click();
      await awaitServerMutations(page);
      await expectStreamReleased(conversationId);
    } finally {
      await context.close();
    }
  });

  test("the queue drag handle is a single, named, keyboard-operable stop", async ({
    adminPage,
  }) => {
    test.setTimeout(180_000);

    const conversationId = await startSlowTurn(adminPage);
    await queueDuringTurn(adminPage, `${KEYBOARD_DRAG_LEAD} ${shortId()}`);
    await queueDuringTurn(adminPage, `Second in line ${shortId()}`);

    await expect(queuedMessages(adminPage)).toHaveCount(2);
    await awaitServerMutations(adminPage);

    const firstRow = queuedMessages(adminPage).first();
    const handle = firstRow.getByRole("button", { name: /^Reorder / });

    await expect(handle).toHaveCount(1);
    expect(await firstRow.evaluate((row) => row.tabIndex)).toBe(-1);

    await firstRow.hover();
    await handle.focus();
    await handle.press("Space");

    await expect(dragAnnouncement(adminPage)).toContainText(KEYBOARD_DRAG_LEAD);

    await adminPage.keyboard.press("Escape");

    await stopGeneratingButton(adminPage).click();
    await expectStreamReleased(conversationId);
  });
});
