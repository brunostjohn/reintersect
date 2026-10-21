import { expect, type Locator, type Page } from "@playwright/test";
import { awaitServerMutations, setConversationTitle, shortId } from "$e2e/fixtures";
import { agentTurnRows, openAgentChain } from "$e2e/fixtures/agentTurns";
import { PHONE_CONTEXT_OPTIONS } from "$e2e/fixtures/browserContext";
import {
  createSeededHarnessConversation,
  HARNESS_SUBAGENT_BRIEF,
  HARNESS_SUBAGENT_DESCRIPTION,
} from "$e2e/fixtures/harnessTranscript";
import {
  agentComposerInput,
  agentLabel,
  agentTest,
  expandChainStep,
  latestTurnRows,
  startHarnessConversation,
  waitForTurnSettled,
} from "./helpers";

const test = agentTest;

const SUBAGENT_DESCRIPTION = "List files in the workspace";

const SUBAGENT_RESULT = "contains 3 entries";

const BACKGROUND_DESCRIPTION = "Run background tick loop";

const startSubagentTurn = (page: Page) =>
  startHarnessConversation({
    page,
    agent: "Claude Code",
    prompt: `Hand this to a subagent ${shortId()}`,
  });

const chainSteps = (scope: Locator) => scope.locator("[data-part-activity]");

const conversationPanel = (page: Page) =>
  page.getByRole("complementary", { name: "Conversation panel" });

const panelTabs = (page: Page) =>
  conversationPanel(page).getByRole("tablist", { name: "Panel tabs" }).getByRole("tab");

const panelTab = (page: Page, title: string) =>
  panelTabs(page).filter({ has: page.getByTitle(title, { exact: true }) });

const subagentTranscript = (page: Page) =>
  page.getByRole("region", { name: "What the subagent did" });

test.describe("harness activity", () => {
  test("the transcript shows a running subagent step, then the finished one", async ({
    adminPage: page,
  }) => {
    const conversationId = await startSubagentTurn(page);
    const turn = await latestTurnRows(page);
    await openAgentChain(turn);

    await expect(
      chainSteps(turn).filter({ hasText: /Running a subagent to list files in the workspace/ }),
    ).toBeVisible({ timeout: 30_000 });

    await waitForTurnSettled(page, conversationId);
    await expect(turn.filter({ hasText: "The subagent counted three entries" })).toBeVisible();

    const chain = await openAgentChain(turn);
    const finished = chainSteps(chain).filter({
      hasText: "Ran a subagent to list files in the workspace.",
    });
    const detail = chain.locator("[data-subagent-detail]");
    await expect(finished).toBeVisible();
    await expandChainStep(finished);

    await expect(detail).toContainText("List the files in the current directory");
    await expect(detail).toContainText(SUBAGENT_RESULT);
    await expect(
      detail.getByRole("button", { name: `Open subagent: ${SUBAGENT_DESCRIPTION}`, exact: true }),
    ).toBeVisible();
  });

  test("the Activity tab lists the subagent and opens its transcript in a tab", async ({
    adminPage: page,
  }) => {
    const conversationId = await startSubagentTurn(page);
    await waitForTurnSettled(page, conversationId);

    const panel = conversationPanel(page);
    await page.getByRole("button", { name: "Toggle panel" }).click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "New tab" }).click();
    await page.getByRole("menuitem", { name: "Activity", exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(panelTab(page, "Activity")).toHaveAttribute("aria-selected", "true");

    const list = panel.getByRole("region", { name: "Subagents and background tasks" });
    const subagent = list.getByRole("button", {
      name: `Open subagent: ${SUBAGENT_DESCRIPTION}`,
      exact: true,
    });
    await expect(subagent).toBeVisible();
    await expect(subagent).toContainText("Done");
    await subagent.click();

    await expect(panelTabs(page)).toHaveText(["Activity", SUBAGENT_DESCRIPTION]);
    await expect(panelTab(page, SUBAGENT_DESCRIPTION)).toHaveAttribute("aria-selected", "true");
    await expect(subagentTranscript(page)).toContainText(SUBAGENT_RESULT, { timeout: 15_000 });
    await awaitServerMutations(page);
  });

  test("a background command's output expands in place", async ({ adminPage: page }) => {
    const conversationId = await startHarnessConversation({
      page,
      agent: "Claude Code",
      prompt: `Keep it going in the background ${shortId()}`,
    });
    await waitForTurnSettled(page, conversationId);

    const chain = await openAgentChain(await latestTurnRows(page));
    const step = chainSteps(chain).filter({ hasText: "echo tick" });
    const detail = chain.locator("[data-background-command-detail]");
    await expect(step).toBeVisible();
    await expandChainStep(step);
    await expect(detail).toContainText(BACKGROUND_DESCRIPTION);
    await detail.getByRole("button", { name: "Show output", exact: true }).click();

    const panel = conversationPanel(page);
    await expect(panel).toBeVisible();
    await expect(panelTab(page, "Activity")).toHaveAttribute("aria-selected", "true");

    const task = panel.locator('[data-task-kind="BackgroundCommand"]');
    const toggle = task.getByRole("button", { name: `Output: ${BACKGROUND_DESCRIPTION}` });
    const output = task.locator("[data-task-output]");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(output).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(output).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(output).toBeVisible();
    await awaitServerMutations(page);
  });

  test("a persisted subagent step loads its brief when it is expanded", async ({
    adminPage: page,
    workspaceActors,
  }) => {
    const { id, assistantMessageId, turnRowCount, cleanup } = await createSeededHarnessConversation(
      {
        memberId: workspaceActors.admin.memberId,
        organizationId: workspaceActors.workspace.id,
        title: `Persisted activity ${shortId()}`,
        turn: "claudeCodeActivity",
      },
    );
    const turn = agentTurnRows(page, assistantMessageId);

    try {
      await page.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(page)).toBeVisible({ timeout: 30_000 });
      await expect(agentLabel(page)).toContainText("Claude Code");
      await expect(turn).toHaveCount(turnRowCount, { timeout: 30_000 });
      await expect(chainSteps(turn)).toHaveCount(0);

      const chain = await openAgentChain(turn);
      const subagent = chainSteps(chain).filter({ hasText: HARNESS_SUBAGENT_DESCRIPTION });
      const detail = chain.locator("[data-subagent-detail]");
      await expect(subagent).toHaveAttribute("aria-expanded", "false");
      await expect(detail).toHaveCount(0);

      await expandChainStep(subagent);
      await expect(detail).toContainText(HARNESS_SUBAGENT_BRIEF);
    } finally {
      await page.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(page).toHaveURL(/\/agents$/);
      await expect(turn).toHaveCount(0);
      await awaitServerMutations(page);
      await cleanup();
    }
  });

  test.describe("on a phone", () => {
    test.skip(({ browserName }) => browserName !== "chromium", "phone forks are chromium-only");

    test("the panel drawer opens Activity and the subagent tab", async ({
      adminPage,
      browser,
      workspaceActors,
    }) => {
      test.slow();
      const conversationId = await startSubagentTurn(adminPage);
      await waitForTurnSettled(adminPage, conversationId);

      const title = `Phone activity ${shortId()}`;
      await setConversationTitle(conversationId, title);

      const context = await browser.newContext({
        ...PHONE_CONTEXT_OPTIONS,
        storageState: workspaceActors.adminStorageState,
      });
      const page = await context.newPage();

      try {
        await page.goto(`/agents/${conversationId}`, { waitUntil: "load" });
        await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({
          timeout: 15_000,
        });

        const drawer = page.getByRole("dialog", { name: title });
        await expect(drawer).toHaveCount(0);

        await page.getByRole("button", { name: "New tab" }).click();
        await page
          .getByRole("dialog", { name: "New tab" })
          .getByRole("button", { name: "Activity" })
          .click();
        await expect(drawer).toBeVisible();

        const tabs = drawer.getByRole("tablist", { name: "Panel tabs" }).getByRole("tab");
        await expect(tabs).toHaveText(["Activity"]);

        await drawer
          .getByRole("button", { name: `Open subagent: ${SUBAGENT_DESCRIPTION}` })
          .click();
        await expect(tabs).toHaveText(["Activity", SUBAGENT_DESCRIPTION]);
        await expect(drawer.getByRole("region", { name: "What the subagent did" })).toContainText(
          SUBAGENT_RESULT,
          { timeout: 15_000 },
        );

        await page.keyboard.press("Escape");
        await expect(drawer).toHaveCount(0);
        await awaitServerMutations(page);
      } finally {
        await context.close();
      }
    });
  });
});
