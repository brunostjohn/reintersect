import { expect, type Locator, type Page } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import { agentTurnRows, openAgentChain } from "$e2e/fixtures/agentTurns";
import {
  createSeededHarnessConversation,
  HARNESS_COMMAND,
  HARNESS_COMMAND_OUTPUT_LINE,
  HARNESS_NOTES_PATH,
  type SeededHarnessTurnName,
} from "$e2e/fixtures/harnessTranscript";
import {
  agentComposerInput,
  agentLabel,
  compactedRow,
  conversationRows,
  expandChainStep,
  type HarnessName,
  harnessTest,
  latestTurnRows,
  runCompactCommand,
  sendAgentPrompt,
  sendMessageButton,
  startHarnessConversation,
  stopGeneratingButton,
  waitForTurnSettled,
} from "./helpers";

const test = harnessTest;

const HARNESSES = ["Claude Code", "Codex"] as const satisfies readonly HarnessName[];

const SEEDED_TURNS = {
  "Claude Code": "claudeCode",
  Codex: "codex",
} as const satisfies Record<HarnessName, SeededHarnessTurnName>;

const CONTINUE_PROMPT = "Continue from where you stopped.";

const chainSteps = (scope: Locator) => scope.locator("[data-part-activity]");

const questionCard = (page: Page) => page.locator("svelte=ClientToolResolver");

const errorCard = (page: Page) => page.getByTestId("agent-error-card");

for (const agent of HARNESSES) {
  test.describe(`${agent} transcript`, () => {
    test("a turn that edits files shows its file steps with diffs", async ({ adminPage: page }) => {
      const conversationId = await startHarnessConversation({
        page,
        agent,
        prompt: `Please edit files ${shortId()}`,
      });
      await waitForTurnSettled(page, conversationId);

      const turn = await latestTurnRows(page);
      await expect(turn.filter({ hasText: "changed alpha to beta" })).toBeVisible();

      const chain = await openAgentChain(turn);
      await expect(chainSteps(chain).filter({ hasText: "Created notes.md." })).toBeVisible();

      const edited = chainSteps(chain).filter({ hasText: "Edited notes.md." });
      await expect(edited).toBeVisible();
      await expandChainStep(edited);
      await expect(chain.locator('[data-file-diff="notes.md"]')).toBeVisible();
      await expect(chain.getByLabel("Copy patch", { exact: true })).toBeVisible();
    });

    test("a web search turn shows a web search step", async ({ adminPage: page }) => {
      const conversationId = await startHarnessConversation({
        page,
        agent,
        prompt: `Do a web search ${shortId()}`,
      });
      await waitForTurnSettled(page, conversationId);

      const turn = await latestTurnRows(page);
      await expect(
        turn.filter({ hasText: "A custom policy narrows that to named hosts" }),
      ).toBeVisible();

      const chain = await openAgentChain(turn);
      await expect(
        chainSteps(chain).filter({
          hasText: "Searched the web for Vercel Sandbox network policy.",
        }),
      ).toBeVisible();
    });

    test("a question shows the question card and the answer continues the conversation", async ({
      adminPage: page,
    }) => {
      test.slow();
      const conversationId = await startHarnessConversation({
        page,
        agent,
        prompt: `Ask me before you deploy ${shortId()}`,
      });

      const card = questionCard(page);
      await expect(card.getByText("Which environment should I target?")).toBeVisible({
        timeout: 45_000,
      });
      await expect(sendMessageButton(page)).toHaveCount(0);
      await card.getByRole("button", { name: /Staging/ }).click();

      await expect(card.getByText("Which checks should run first?")).toBeVisible();
      await expect(card.getByText("Pick any that apply")).toBeVisible();

      const unitTests = card.getByRole("checkbox", { name: /Unit tests/ });
      const typeChecks = card.getByRole("checkbox", { name: /Type checks/ });
      await unitTests.click();
      await typeChecks.click();
      await expect(unitTests).toBeChecked();
      await expect(typeChecks).toBeChecked();
      await card.getByRole("button", { name: "Done", exact: true }).click();

      await expect(card).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByText(/They chose .Staging.\./)).toBeVisible({ timeout: 45_000 });
      await expect(page.getByText(/They chose .Unit tests., .Type checks.\./)).toBeVisible();
      await waitForTurnSettled(page, conversationId);
    });

    test("steering a long task splits the reply around the steer", async ({ adminPage: page }) => {
      test.slow();
      const conversationId = await startHarnessConversation({
        page,
        agent,
        prompt: `Start the long task ${shortId()}`,
      });
      await expect(stopGeneratingButton(page)).toBeVisible({ timeout: 30_000 });
      await expect(conversationRows(page)).toHaveCount(2);

      const reply = await latestTurnRows(page);
      await openAgentChain(reply);
      await expect(chainSteps(reply).filter({ hasText: "Watching " })).toBeVisible({
        timeout: 30_000,
      });
      const waiting = reply.locator("[data-turn-waiting]");
      await expect(waiting).toBeVisible();
      await expect(waiting.getByRole("status")).toHaveText(/^Waiting for /);

      const note = `Keep the output short ${shortId()}`;
      const input = agentComposerInput(page);
      await input.click();
      await input.pressSequentially(note);
      await expect(page.getByRole("button", { name: "Queue message", exact: true })).toBeVisible();
      await input.press("ControlOrMeta+Enter");

      await expect(conversationRows(page)).toHaveCount(4, { timeout: 60_000 });
      await expect(conversationRows(page).nth(2)).toContainText(note);

      const continuation = await latestTurnRows(page);
      const continued = continuation.filter({ hasText: "Got your note:" });
      await expect(continued).toContainText(note, { timeout: 30_000 });
      await expect(continued).toContainText("The long task finished.");
      await expect(reply.filter({ hasText: "The long task finished." })).toHaveCount(0);
      await waitForTurnSettled(page, conversationId);
    });

    test("an unauthorized turn shows the reconnect card and Try again continues it", async ({
      adminPage: page,
    }) => {
      test.slow();
      const conversationId = await startHarnessConversation({
        page,
        agent,
        prompt: `This call is unauthorized ${shortId()}`,
      });

      const card = errorCard(page);
      await expect(card).toBeVisible({ timeout: 45_000 });
      await expect(card).toContainText("rejected your connection");
      await expect(card.getByRole("button", { name: "Reconnect", exact: true })).toBeVisible();

      const tryAgain = card.getByRole("button", { name: "Try again", exact: true });
      await expect(tryAgain).toBeVisible({ timeout: 30_000 });
      await expect(sendMessageButton(page)).toBeVisible({ timeout: 30_000 });
      await tryAgain.click();

      await expect(page.locator("blockquote").getByText(CONTINUE_PROMPT)).toBeVisible({
        timeout: 45_000,
      });
      await expect(conversationRows(page)).toHaveCount(2);
      await waitForTurnSettled(page, conversationId);
    });

    test("a persisted turn opens collapsed and loads each step's detail when expanded", async ({
      adminPage: page,
      workspaceActors,
    }) => {
      const { id, assistantMessageId, turnRowCount, cleanup } =
        await createSeededHarnessConversation({
          memberId: workspaceActors.admin.memberId,
          organizationId: workspaceActors.workspace.id,
          title: `${agent} transcript ${shortId()}`,
          turn: SEEDED_TURNS[agent],
        });
      const turn = agentTurnRows(page, assistantMessageId);

      try {
        await page.goto(`/agents/${id}`, { waitUntil: "load" });
        await expect(agentComposerInput(page)).toBeVisible({ timeout: 30_000 });
        await expect(agentLabel(page)).toContainText(agent);
        await expect(turn).toHaveCount(turnRowCount, { timeout: 30_000 });
        await expect(sendMessageButton(page)).toBeVisible();
        await expect(stopGeneratingButton(page)).toBeHidden();
        await expect(chainSteps(turn)).toHaveCount(0);

        const chain = await openAgentChain(turn);
        const command = chainSteps(chain).filter({ hasText: HARNESS_COMMAND });
        const edited = chainSteps(chain).filter({ hasText: `Edited ${HARNESS_NOTES_PATH}.` });
        const terminal = chain.getByRole("log", { name: "Command output" });
        const diff = chain.locator(`[data-file-diff="${HARNESS_NOTES_PATH}"]`);
        await expect(
          chainSteps(chain).filter({ hasText: `Created ${HARNESS_NOTES_PATH}.` }),
        ).toBeVisible();
        await expect(command).toHaveAttribute("aria-expanded", "false");
        await expect(edited).toHaveAttribute("aria-expanded", "false");
        await expect(terminal).toHaveCount(0);
        await expect(diff).toHaveCount(0);

        await expandChainStep(command);
        await expect(terminal).toContainText(HARNESS_COMMAND_OUTPUT_LINE);

        await expandChainStep(edited);
        await expect(diff).toBeVisible();
        await expect(chain.getByLabel("Copy patch", { exact: true })).toBeVisible();
      } finally {
        await page.getByRole("link", { name: "New Agent", exact: true }).click();
        await expect(page).toHaveURL(/\/agents$/);
        await expect(turn).toHaveCount(0);
        await awaitServerMutations(page);
        await cleanup();
      }
    });
  });
}

test.describe("Claude Code compaction", () => {
  test("/compact shows the compaction divider and no error card", async ({ adminPage: page }) => {
    test.slow();
    const prompt = `Before compacting ${shortId()}`;
    const conversationId = await startHarnessConversation({ page, agent: "Claude Code", prompt });

    await expect(page.locator("blockquote").getByText(prompt)).toBeVisible({ timeout: 30_000 });
    await waitForTurnSettled(page, conversationId);

    await runCompactCommand(page, agentComposerInput(page));
    await expect(compactedRow(page)).toBeVisible({ timeout: 60_000 });
    await expect(sendMessageButton(page)).toBeVisible({ timeout: 30_000 });
    await expect(errorCard(page)).toHaveCount(0);

    const followUp = `After compacting ${shortId()}`;
    await sendAgentPrompt(page, followUp);
    await expect(page.locator("blockquote").getByText(followUp)).toBeVisible({ timeout: 30_000 });
    await waitForTurnSettled(page, conversationId);
    await expect(errorCard(page)).toHaveCount(0);
  });
});
