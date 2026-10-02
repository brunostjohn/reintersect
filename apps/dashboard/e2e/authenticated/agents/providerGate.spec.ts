import { expect } from "@playwright/test";
import {
  connectFixtureModelAuth,
  disconnectFixtureModelAuth,
  isolatedTest,
  shortId,
} from "$e2e/fixtures";
import {
  agentComposerInput,
  agentLabel,
  harnessTest,
  startHarnessConversation,
  waitForTurnSettled,
} from "./helpers";

const test = isolatedTest;

const AGENT_GATE_BODY =
  "Connect OpenAI Codex to reply. Conversations can't switch agents after the first message.";

test.describe("model provider gate", () => {
  test("gates the composer until a model provider is connected", async ({
    adminPage,
    workspaceActors,
  }) => {
    const { userId } = workspaceActors.admin;
    await disconnectFixtureModelAuth({ userId });

    await adminPage.goto("/agents?prompt=Set+up+this+repository", { waitUntil: "load" });

    const gate = adminPage.getByTestId("no-model-provider");
    await expect(gate).toBeVisible({ timeout: 15_000 });
    await expect(gate.getByText("No model provider connected")).toBeVisible();

    await gate.getByRole("button", { name: "Connect a provider" }).click();
    const picker = adminPage.getByRole("dialog", { name: "Connect a provider" });
    await expect(picker.getByRole("button", { name: "OpenAI Codex", exact: true })).toBeVisible();
    await expect(picker.getByRole("button", { name: "Claude Code", exact: true })).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(picker).toBeHidden();

    await connectFixtureModelAuth({ userId, refreshFailedAt: new Date() });
    await adminPage.reload({ waitUntil: "load" });

    await expect(gate.getByText("Claude Code needs reconnecting")).toBeVisible({
      timeout: 15_000,
    });

    await gate.getByRole("button", { name: "Reconnect" }).click();
    await expect(picker).toBeVisible();
    await adminPage.keyboard.press("Escape");
    await expect(picker).toBeHidden();

    await connectFixtureModelAuth({ userId });
    await adminPage.reload({ waitUntil: "load" });

    const input = agentComposerInput(adminPage);
    await expect(input).toBeVisible({ timeout: 15_000 });
    await expect(input).toBeEditable();
    await expect(input).toContainText("Set up this repository");
    await expect(gate).toHaveCount(0);
  });
});

harnessTest.describe("agent provider gate", () => {
  harnessTest(
    "a Codex conversation asks for Codex until the member connects it again",
    async ({ adminPage, workspaceActors }) => {
      harnessTest.slow();
      const { userId } = workspaceActors.admin;
      const conversationId = await startHarnessConversation({
        page: adminPage,
        agent: "Codex",
        prompt: `Gate the agent ${shortId()}`,
      });
      await waitForTurnSettled(adminPage, conversationId);

      await disconnectFixtureModelAuth({ userId, provider: "OpenAICodex" });
      await adminPage.reload({ waitUntil: "load" });

      const gate = adminPage.getByTestId("no-model-provider");
      await expect(gate).toBeVisible({ timeout: 15_000 });
      await expect(
        gate.getByText("This conversation runs on Codex", { exact: true }),
      ).toBeVisible();
      await expect(gate.getByText(AGENT_GATE_BODY, { exact: true })).toBeVisible();
      await expect(agentComposerInput(adminPage)).toHaveCount(0);

      await gate.getByRole("button", { name: "Connect OpenAI Codex", exact: true }).click();
      const connectDialog = adminPage.getByRole("dialog", { name: "Connect OpenAI Codex" });
      await expect(connectDialog).toBeVisible();
      await adminPage.keyboard.press("Escape");
      await expect(connectDialog).toBeHidden();

      await connectFixtureModelAuth({
        userId,
        provider: "OpenAICodex",
        refreshFailedAt: new Date(),
      });
      await adminPage.reload({ waitUntil: "load" });
      await expect(gate.getByText("OpenAI Codex needs reconnecting")).toBeVisible({
        timeout: 15_000,
      });
      await expect(gate.getByRole("button", { name: "Reconnect", exact: true })).toBeVisible();

      await connectFixtureModelAuth({ userId, provider: "OpenAICodex" });
      await adminPage.reload({ waitUntil: "load" });

      const input = agentComposerInput(adminPage);
      await expect(input).toBeVisible({ timeout: 15_000 });
      await expect(input).toBeEditable();
      await expect(gate).toHaveCount(0);
      await expect(agentLabel(adminPage)).toContainText("Codex");
    },
  );
});
