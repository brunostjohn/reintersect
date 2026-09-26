import type { LinksIndexDocument } from "@reintersect/effect/types";
import type { FederatedMultiSearchParams, Hit } from "meilisearch";
import { expect } from "@playwright/test";
import { shortId, isolatedTest as test } from "$e2e/fixtures";
import { EFFECT_URL, seedWebRecord } from "$e2e/support/references";

test("the Links category lists a shared link", async ({ adminHomePage: page, workspaceActors }) => {
  const suffix = shortId();
  const title = `Effect typed errors ${suffix}`;
  const query = `typed errors ${suffix}`;
  const sharedAt = Math.floor(Date.now() / 1000);
  const seeded = await seedWebRecord({
    organizationId: workspaceActors.workspace.id,
    url: EFFECT_URL,
    title,
  });

  try {
    const hit = {
      id: `link_${suffix}`,
      orgId: workspaceActors.workspace.id,
      externalRef: `web:${seeded.details.identifier}`,
      connectorResourceId: `connector_${suffix}`,
      webPageId: seeded.details.webPageId,
      url: EFFECT_URL,
      dedupeKey: EFFECT_URL,
      host: seeded.details.host,
      title,
      description: `How ${title} are modelled and handled.`,
      excerpt: "Typed errors live in the error channel.",
      siteName: "Effect",
      memberIds: [workspaceActors.admin.memberId],
      circleIds: [],
      sharedByMemberIds: [workspaceActors.admin.memberId],
      firstSharedAt: sharedAt,
      lastSharedAt: sharedAt,
      embeddingText: title,
      _federation: { indexUid: "links", queriesPosition: 0, weightedRankingScore: 1 },
    } satisfies Hit<LinksIndexDocument>;

    await page.route("**/multi-search", (route) => {
      const request = route.request().postDataJSON() as FederatedMultiSearchParams;
      const hits = request.queries.some(({ indexUid, q }) => indexUid === "links" && q === query)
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

    await page.goto("/?search=links", { waitUntil: "load" });

    const palette = page.getByRole("dialog", { name: "Search" });
    const search = palette.getByPlaceholder("Search or ask a question…");
    const links = palette.getByRole("radio", { name: "Links", exact: true });
    await expect(search).toBeFocused();
    await expect(links).toHaveAttribute("aria-checked", "true");

    await search.fill(query);

    const result = palette.locator('[role="option"][data-result-kind="link"]');
    await expect(result).toHaveCount(1);
    await expect(result).toContainText(title);
  } finally {
    await seeded.cleanup();
  }
});
