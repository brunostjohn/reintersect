import type { AgentConversationsIndexDocument } from "@reintersect/backend/meilisearch";
import type { FederatedMultiSearchParams, Hit } from "meilisearch";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createUnfinishedAgentConversation,
  shortId,
  isolatedTest as test,
} from "$e2e/fixtures";

const AGENT_CHATS_CHIP = /^(Agents|Clankers|Meeseeks)$/;

const HIGHLIGHTED_WORD = "rollout";

test("An agent chats search shows the indexed summary and opens the chat", async ({
  adminHomePage: page,
  workspaceActors,
}) => {
  const suffix = shortId();
  const title = `Palette ${HIGHLIGHTED_WORD} chat ${suffix}`;
  const summary = `How should the palette rank a ${HIGHLIGHTED_WORD} ${suffix} chat`;
  const query = `${HIGHLIGHTED_WORD} ${suffix}`;
  const updatedAt = Math.floor(Date.now() / 1000);
  const { id, cleanup } = await createUnfinishedAgentConversation({
    memberId: workspaceActors.admin.memberId,
    organizationId: workspaceActors.workspace.id,
    title,
    hasError: false,
  });

  try {
    const hit = {
      id,
      orgId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
      title,
      summary,
      memberIds: [workspaceActors.admin.memberId],
      circleIds: [],
      messageIds: [],
      messageCount: 2,
      agentKind: "reintersect",
      purpose: "chat",
      createdAt: updatedAt,
      updatedAt,
      _matchesPosition: {
        summary: [{ start: summary.indexOf(HIGHLIGHTED_WORD), length: HIGHLIGHTED_WORD.length }],
      },
      _federation: { indexUid: "agentConversations", queriesPosition: 0, weightedRankingScore: 1 },
    } satisfies Hit<AgentConversationsIndexDocument>;

    await page.route("**/multi-search", (route) => {
      const request = route.request().postDataJSON() as FederatedMultiSearchParams;
      const hits = request.queries.some(
        ({ indexUid, q }) => indexUid === "agentConversations" && q === query,
      )
        ? [hit]
        : [];

      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          estimatedTotalHits: hits.length,
          hits,
          limit: 50,
          offset: 0,
          processingTimeMs: 1,
        }),
      });
    });

    await page.locator("body").press("ControlOrMeta+K");

    const palette = page.getByRole("dialog", { name: "Search" });
    const search = palette.getByPlaceholder("Search or ask a question…");
    const agentChats = palette.getByRole("radio", { name: AGENT_CHATS_CHIP });
    await expect(search).toBeFocused();

    await agentChats.click();
    await expect(agentChats).toHaveAttribute("aria-checked", "true");

    await search.fill(query);

    const result = palette.locator('[role="option"][data-result-kind="agentConversation"]');
    await expect(result).toHaveCount(1);
    await expect(result).toContainText(title);
    await expect(result.locator("mark")).toHaveText(HIGHLIGHTED_WORD);

    await result.click();
    await expect(page).toHaveURL(`/agents/${id}`);
    await expect(palette).toBeHidden();
  } finally {
    await awaitServerMutations(page);
    await cleanup();
  }
});
