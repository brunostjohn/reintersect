import { expect, type Locator } from "@playwright/test";
import { awaitServerMutations, shortId } from "$e2e/fixtures";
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
import {
  agentComposerInput,
  agentTest,
  conversationRows,
  sendMessageButton,
  stopGeneratingButton,
} from "./helpers";

const test = agentTest;

const chainToggle = (row: Locator) => row.locator('button[aria-expanded="false"]').first();
const chainSteps = (row: Locator) => row.locator("[data-part-activity]");

test.describe("coding transcript", () => {
  test("a persisted coding turn renders its setup, command, change, and pull request cards", async ({
    adminPage,
    workspaceActors,
  }) => {
    const { id, cleanup } = await createSeededCodingConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Coding transcript ${shortId()}`,
    });

    try {
      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });
      await expect(conversationRows(adminPage)).toHaveCount(2, { timeout: 30_000 });

      const assistantRow = conversationRows(adminPage).last();
      await chainToggle(assistantRow).click();
      await expect(chainSteps(assistantRow)).toHaveCount(CODING_CHAIN_ROW_COUNT);

      await chainSteps(assistantRow).nth(CODING_REPOSITORY_STEP_INDEX).click();
      await expect(assistantRow.locator("[data-repository-setup]")).toBeVisible();

      await chainSteps(assistantRow).nth(CODING_COMMAND_STEP_INDEX).click();

      const command = assistantRow.locator(`[data-command-id="${CODING_COMMAND_ID}"]`);
      await expect(command).toBeVisible();
      await expect(command).toHaveAttribute("data-command-status", CODING_COMMAND_STATUS);

      const terminal = command.getByRole("log", { name: "Command output" });
      await expect(terminal).toBeVisible();
      await expect(terminal).toContainText(CODING_COMMAND_OUTPUT_LINE);

      await expect(assistantRow.locator(`a[href="${CODING_PULL_REQUEST_URL}"]`)).toBeVisible();
    } finally {
      await adminPage.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(conversationRows(adminPage)).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await cleanup();
    }
  });

  test("the seeded turn is idle", async ({ adminPage, workspaceActors }) => {
    const { id, cleanup } = await createSeededCodingConversation({
      memberId: workspaceActors.admin.memberId,
      organizationId: workspaceActors.workspace.id,
      title: `Coding transcript ${shortId()}`,
    });

    try {
      await adminPage.goto(`/agents/${id}`, { waitUntil: "load" });
      await expect(agentComposerInput(adminPage)).toBeVisible({ timeout: 30_000 });
      await expect(conversationRows(adminPage)).toHaveCount(2, { timeout: 30_000 });

      await expect(sendMessageButton(adminPage)).toBeVisible();
      await expect(stopGeneratingButton(adminPage)).toBeHidden();
    } finally {
      await adminPage.getByRole("link", { name: "New Agent", exact: true }).click();
      await expect(adminPage).toHaveURL(/\/agents$/);
      await expect(conversationRows(adminPage)).toHaveCount(0);
      await awaitServerMutations(adminPage);
      await cleanup();
    }
  });
});
