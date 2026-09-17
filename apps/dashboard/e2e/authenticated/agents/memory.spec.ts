import { expect } from "@playwright/test";
import { createCircle, shortId, waitForGenerationSettled } from "$e2e/fixtures";
import {
  cleanupAgentMemory,
  cleanupAgentMemoryProfiles,
  latestUserMessageId,
  seedAgentMemory,
  seedAgentMemoryProfile,
} from "$e2e/fixtures/agentMemory";
import {
  AGENT_CONVERSATION_URL_PATTERN,
  agentTest,
  conversationIdFromPage,
  openAgentComposer,
  pickAgentModel,
  sendAgentPrompt,
} from "./helpers";

const test = agentTest;

test.describe("agent memory", () => {
  test("the memory page shows the profile, and no surface names a fact", async ({
    adminPage,
    workspaceActors,
  }) => {
    const suffix = shortId();
    const personalSummary = `Bruno moved to Lisbon in October ${suffix}`;
    const workspaceSummary = `The workspace calls its sync engine Zero ${suffix}`;
    const factText = `Bruno wants the code first ${suffix}`;
    const prompt = `Note this ${suffix}`;
    const seededMemories: string[] = [];
    const seededProfiles: string[] = [];

    try {
      await openAgentComposer(adminPage);
      await pickAgentModel(adminPage, "Fixture: Echo");
      await sendAgentPrompt(adminPage, prompt);

      await expect(adminPage).toHaveURL(AGENT_CONVERSATION_URL_PATTERN);

      const conversationId = conversationIdFromPage(adminPage);

      await waitForGenerationSettled(conversationId);

      seededMemories.push(
        await seedAgentMemory({
          organizationId: workspaceActors.workspace.id,
          scopeKind: "member",
          memberId: workspaceActors.admin.memberId,
          kind: "preference",
          text: factText,
          provenance: {
            conversationId,
            userMessageId: await latestUserMessageId(conversationId),
          },
        }),
      );

      const memberProfileId = await seedAgentMemoryProfile({
        organizationId: workspaceActors.workspace.id,
        scopeKind: "member",
        memberId: workspaceActors.admin.memberId,
        summary: personalSummary,
      });

      seededProfiles.push(
        memberProfileId,
        await seedAgentMemoryProfile({
          organizationId: workspaceActors.workspace.id,
          scopeKind: "workspace",
          summary: workspaceSummary,
        }),
      );

      await adminPage.goto("/settings/agents/memory", { waitUntil: "load" });

      await expect(adminPage.getByText(personalSummary)).toBeVisible({ timeout: 30_000 });
      await expect(adminPage.getByText(workspaceSummary)).toBeVisible();
      await expect(adminPage.getByText(/^Updated /).first()).toBeVisible();
      await expect(adminPage.getByText(factText)).toHaveCount(0);

      await cleanupAgentMemoryProfiles([memberProfileId]);

      await expect(adminPage.getByRole("heading", { name: "Nothing yet" })).toBeVisible({
        timeout: 30_000,
      });
      await expect(adminPage.getByText(personalSummary)).toHaveCount(0);
      await expect(adminPage.getByText(workspaceSummary)).toBeVisible();

      await adminPage.goto(`/agents/${conversationId}`, { waitUntil: "load" });

      await expect(adminPage.getByText(prompt).first()).toBeVisible({ timeout: 30_000 });
      await expect(adminPage.getByText(factText)).toHaveCount(0);
      await expect(adminPage.getByText(/Remembered/)).toHaveCount(0);
    } finally {
      await cleanupAgentMemoryProfiles(seededProfiles);
      await cleanupAgentMemory(seededMemories);
    }
  });

  test("a circle's memory tab shows the circle profile to every member", async ({
    adminPage,
    userPage,
    workspaceActors,
  }) => {
    const suffix = shortId();
    const circleSummary = `The launch retro runs every Friday ${suffix}`;
    const seededProfiles: string[] = [];
    const circle = await createCircle({
      name: `Memory ${suffix}`,
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      members: [{ memberId: workspaceActors.user.memberId }],
    });

    try {
      seededProfiles.push(
        await seedAgentMemoryProfile({
          organizationId: workspaceActors.workspace.id,
          scopeKind: "circle",
          teamId: circle.id,
          summary: circleSummary,
        }),
      );

      const memoryUrl = `/settings/circle/${circle.slug}/memory`;

      await userPage.goto(memoryUrl, { waitUntil: "load" });

      await expect(userPage.getByText(circleSummary)).toBeVisible({ timeout: 30_000 });
      await expect(userPage.getByRole("button", { name: "Forget" })).toHaveCount(0);

      await adminPage.goto(memoryUrl, { waitUntil: "load" });

      await expect(adminPage.getByText(circleSummary)).toBeVisible({ timeout: 30_000 });
      await expect(adminPage.getByRole("button", { name: "Forget" })).toHaveCount(0);
    } finally {
      await cleanupAgentMemoryProfiles(seededProfiles);
      await circle.deleteCircle();
    }
  });
});
