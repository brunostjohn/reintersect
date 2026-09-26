import { expect } from "@playwright/test";
import { shortId } from "$e2e/fixtures";
import { createCitedAgentConversation } from "$e2e/fixtures/citedAgentConversation";
import { awaitServerMutations } from "$e2e/fixtures/serverMutations";
import { EFFECT_TITLE, EFFECT_URL, seedWebRecord, stubWebResolve } from "$e2e/support/references";
import { agentTest } from "./helpers";

const test = agentTest;

test("hovering a cite chip shows the stored page title", async ({ adminPage, workspaceActors }) => {
  const seeded = await seedWebRecord({
    organizationId: workspaceActors.workspace.id,
    url: EFFECT_URL,
    title: EFFECT_TITLE,
  });
  const conversation = await createCitedAgentConversation({
    memberId: workspaceActors.admin.memberId,
    organizationId: workspaceActors.workspace.id,
    title: `Cited chat ${shortId()}`,
    prompt: "Where should I read about typed errors?",
    reply: `The Effect docs cover typed errors well <Cite url="${EFFECT_URL}" />.`,
  });

  try {
    await stubWebResolve(adminPage, [seeded.details]);
    await adminPage.goto(`/agents/${conversation.id}`, { waitUntil: "load" });

    const chip = adminPage.locator(`a[data-type="externalReference"][data-provider="web"]`).first();
    await expect(chip).toBeVisible({ timeout: 30_000 });
    await chip.hover();

    const card = adminPage.getByRole("dialog");
    await expect(card).toBeVisible();
    await expect(card).toContainText(EFFECT_TITLE);
    await awaitServerMutations(adminPage);
  } finally {
    await conversation.cleanup();
    await seeded.cleanup();
  }
});
