import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationRows,
  latestTurnRows,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
  sendMessageButton,
} from "./helpers";

const test = agentTest;

test.describe("agent error states", () => {
  test("settles a failing generation with a failed error card", async ({ adminPage }) => {
    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Always fails");

    const prompt = `Doomed ${shortId()}`;
    await sendAgentPrompt(adminPage, prompt);

    const errorCard = adminPage.getByTestId("agent-error-card");
    await expect(errorCard).toBeVisible({ timeout: 45_000 });
    await expect(errorCard.getByText("Anthropic is overloaded")).toBeVisible();
    await expect(errorCard.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
  });

  test("recovers from an overload and regenerates after recovery", async ({ adminPage }) => {
    test.setTimeout(120_000);

    await openAgentComposer(adminPage);
    await pickAgentModel(adminPage, "Fixture: Flaky");

    const firstPrompt = `Flaky opener ${shortId()}`;
    await sendAgentPrompt(adminPage, firstPrompt);

    await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);
    await expect(adminPage.getByText("Recovered after the overload.").first()).toBeVisible({
      timeout: 45_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const secondPrompt = `Flaky follow-up ${shortId()}`;
    await sendAgentPrompt(adminPage, secondPrompt);

    const recoveredMarkers = adminPage.getByTestId("agent-error-recovered");
    await expect(recoveredMarkers.last()).toBeVisible({ timeout: 45_000 });
    await expect(recoveredMarkers.last()).toContainText("Anthropic is overloaded. Recovered.");
    await expect(adminPage.locator("blockquote").getByText(secondPrompt)).toBeVisible({
      timeout: 30_000,
    });
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });

    const previousTurnKey = await conversationRows(adminPage).last().getAttribute("data-vrow-key");
    expect(previousTurnKey).not.toBeNull();
    await adminPage.getByRole("button", { name: "Regenerate", exact: true }).last().click();

    await expect
      .poll(() => conversationRows(adminPage).last().getAttribute("data-vrow-key"), {
        timeout: 30_000,
      })
      .not.toBe(previousTurnKey);
    const regeneratedTurn = await latestTurnRows(adminPage);
    await expect(regeneratedTurn.getByTestId("agent-error-recovered")).toContainText(
      "Anthropic is overloaded. Recovered.",
      { timeout: 60_000 },
    );
    await expect(regeneratedTurn.getByText("Recovered after the overload.")).toBeVisible();
    await expect(sendMessageButton(adminPage)).toBeVisible({ timeout: 30_000 });
  });
});
