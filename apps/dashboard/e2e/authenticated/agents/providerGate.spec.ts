import { expect } from "@playwright/test";
import { connectFixtureModelAuth, disconnectFixtureModelAuth, isolatedTest } from "$e2e/fixtures";
import { agentComposerInput } from "./helpers";

const test = isolatedTest;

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
