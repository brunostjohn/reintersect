import { expect, type Locator } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
import { agentTurnRows, openAgentChain } from "$e2e/fixtures/agentTurns";
import {
  CODING_CHAIN_ROW_COUNT,
  CODING_COMMAND_ID,
  CODING_COMMAND_OUTPUT_LINE,
  CODING_COMMAND_STATUS,
  CODING_COMMAND_STEP_INDEX,
  CODING_PULL_REQUEST_URL,
  CODING_REPOSITORY_STEP_INDEX,
  createSeededCodingConversation,
} from "$e2e/fixtures/codingTranscript";
import { expectNoBoundary } from "$e2e/fixtures/virtualLists";
import { agentComposerInput, agentTest, sendMessageButton, stopGeneratingButton } from "./helpers";

const test = agentTest;

const CODING_TURN_ROW_COUNT = 4;

const chainSteps = (chain: Locator) => chain.locator("[data-part-activity]");

test.describe("coding transcript", () => {
  test("incomplete tool results remain readable after reloading", async ({
    adminPage,
    workspaceActors,
  }, testInfo) => {
    const { id, assistantMessageId, cleanup } = await createSeededCodingConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Partial transcript ${shortId()}`,
      parts: [
        {
          type: "tool-ViewAsset",
          toolCallId: "wrapped-asset",
          state: "output-available",
          input: { assetId: "asset-partial" },
          output: { result: { fileName: "screenshot.png" }, images: [] },
        },
        {
          type: "tool-multiChoice",
          toolCallId: "partial-question",
          state: "output-available",
          input: { questions: [{}] },
          output: { answers: [{ selected: "replies", replies: ["Desktop"] }] },
        },
      ],
    });
    const turn = agentTurnRows(adminPage, assistantMessageId);

    try {
      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });

      const chain = await openAgentChain(turn);
      await expect(chain.getByText("Viewed an attachment.", { exact: true })).toBeVisible();
      await chainSteps(chain).filter({ hasText: "Asked 1 question." }).click();
      await expect(chain.getByText("Desktop", { exact: true })).toBeVisible();
      await expectNoBoundary(adminPage);
      await adminPage.screenshot({ path: testInfo.outputPath("partial-payloads.png") });

      await adminPage.reload({ waitUntil: "load" });
      const reloadedChain = await openAgentChain(turn);
      await expect(reloadedChain.getByText("Viewed an attachment.", { exact: true })).toBeVisible();
      await expectNoBoundary(adminPage);
    } finally {
      await adminPage.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(turn).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await cleanup();
    }
  });

  test("a persisted coding turn renders its setup, command, change, and pull request cards", async ({
    adminPage,
    workspaceActors,
  }) => {
    const { id, assistantMessageId, cleanup } = await createSeededCodingConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Coding transcript ${shortId()}`,
    });
    const turn = agentTurnRows(adminPage, assistantMessageId);

    try {
      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });
      await expect(turn).toHaveCount(CODING_TURN_ROW_COUNT, { timeout: 30_000 });

      const chain = await openAgentChain(turn);
      await expect(chainSteps(chain)).toHaveCount(CODING_CHAIN_ROW_COUNT);

      await chainSteps(chain).nth(CODING_REPOSITORY_STEP_INDEX).click();
      await expect(chain.locator("[data-repository-setup]")).toBeVisible();

      await chainSteps(chain).nth(CODING_COMMAND_STEP_INDEX).click();

      const command = chain.locator(`[data-command-id="${CODING_COMMAND_ID}"]`);
      await expect(command).toBeVisible();
      await expect(command).toHaveAttribute("data-command-status", CODING_COMMAND_STATUS);

      const terminal = command.getByRole("log", { name: "Command output" });
      await expect(terminal).toBeVisible();
      await expect(terminal).toContainText(CODING_COMMAND_OUTPUT_LINE);

      await expect(turn.locator(`a[href="${CODING_PULL_REQUEST_URL}"]`)).toBeVisible();
    } finally {
      await adminPage.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(turn).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await cleanup();
    }
  });

  test("the seeded turn is idle", async ({ adminPage, workspaceActors }) => {
    const { id, assistantMessageId, cleanup } = await createSeededCodingConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Coding transcript ${shortId()}`,
    });
    const turn = agentTurnRows(adminPage, assistantMessageId);

    try {
      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });
      await expect(turn).toHaveCount(CODING_TURN_ROW_COUNT, { timeout: 30_000 });

      await expect(sendMessageButton(adminPage)).toBeVisible();
      await expect(stopGeneratingButton(adminPage)).toBeHidden();
    } finally {
      await adminPage.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(turn).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await cleanup();
    }
  });
});
