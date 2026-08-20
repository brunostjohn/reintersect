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

    await adminPage.goto("/agents", { waitUntil: "load" });

    const gate = adminPage.getByTestId("no-model-provider");
    await expect(gate).toBeVisible({ timeout: 15_000 });
    await expect(gate.getByText("No model provider connected")).toBeVisible();

    const connectLink = gate.getByRole("link", { name: "Connect a provider" });
    await expect(connectLink).toBeVisible();
    await expect(connectLink).toHaveAttribute("href", "/settings/agents");

    await connectFixtureModelAuth({ userId, refreshFailedAt: new Date() });
    await adminPage.reload({ waitUntil: "load" });

    await expect(gate.getByText("Claude Code needs reconnecting")).toBeVisible({
      timeout: 15_000,
    });

    const reconnectLink = gate.getByRole("link", { name: "Reconnect" });
    await expect(reconnectLink).toBeVisible();
    await expect(reconnectLink).toHaveAttribute("href", "/settings/agents");

    await connectFixtureModelAuth({ userId });
    await adminPage.reload({ waitUntil: "load" });

    const input = agentComposerInput(adminPage);
    await expect(input).toBeVisible({ timeout: 15_000 });
    await expect(input).toBeEditable();
    await expect(gate).toHaveCount(0);
  });
});
