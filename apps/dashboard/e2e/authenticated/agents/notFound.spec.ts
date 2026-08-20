import { expect } from "@playwright/test";
import { shortId, seededTest as test } from "$e2e/fixtures";

test.describe("agent conversation not found", () => {
  test("shows the not-found state for an unknown conversation id", async ({ adminPage }) => {
    await adminPage.goto(`/agents/e2emissing${shortId()}`, { waitUntil: "load" });

    const notFound = adminPage.getByTestId("agentConversationNotFound");
    await expect(notFound).toBeVisible({ timeout: 15_000 });
    await expect(notFound.getByText("Conversation not found")).toBeVisible();
    await expect(notFound.getByRole("link")).toHaveAttribute("href", "/agents");
  });
});
