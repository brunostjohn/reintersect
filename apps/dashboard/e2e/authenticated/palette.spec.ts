import type { PostsSearchDocument } from "@reintersect/backend/meilisearch";
import type { FederatedMultiSearchParams, Hit } from "meilisearch";
import { expect } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  makePostThroughUI,
  isolatedTest as test,
  waitForCircleSidebar,
} from "$e2e/fixtures";

test("A palette pick opens the conversation and the next open starts fresh", async ({
  adminPage: page,
  workspaceActors,
}) => {
  const circle = await createCircle({
    organizationId: workspaceActors.workspace.id,
    ownerMemberId: workspaceActors.admin.memberId,
  });

  try {
    const content = "A searchable conversation for returning to the same results.";
    const post = await makePostThroughUI({
      circle: circle.slug,
      page,
      postContent: content,
      postTitle: "Search history regression",
    });
    await awaitServerMutations(page);

    const hit = {
      id: new URL(post.postUrl).pathname.split("/").at(-1) ?? "",
      orgId: workspaceActors.workspace.id,
      teamId: circle.id,
      title: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: post.title }] }],
      },
      titleMarkdown: post.title,
      titleWithoutMarkdown: post.title,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: content }] }],
      },
      contentMarkdown: content,
      contentWithoutMarkdown: content,
      summary: content,
      summaryWithoutMarkdown: content,
      betterTitle: post.title,
      authorKind: "member",
      appConversation: false,
      promoted: false,
      createdAt: Date.now(),
      author: {
        id: workspaceActors.admin.memberId,
        userId: workspaceActors.admin.userId,
        firstName: workspaceActors.admin.firstName,
        lastName: workspaceActors.admin.lastName,
        name: workspaceActors.admin.name,
        email: workspaceActors.admin.email,
        orgId: workspaceActors.workspace.id,
        createdAt: Date.now(),
        deactivated: false,
      },
      circle: {
        id: circle.id,
        name: circle.name,
        description: null,
        emoji: circle.emoji,
        slug: circle.slug,
        orgId: workspaceActors.workspace.id,
      },
      _matchesPosition: {},
      _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
    } satisfies Hit<PostsSearchDocument>;

    await page.route("**/multi-search", (route) => {
      const request = route.request().postDataJSON() as FederatedMultiSearchParams;
      const hits = request.queries.some(
        ({ indexUid, q }) => indexUid === "posts" && q === post.title,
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

    await page.getByRole("button", { name: "Search", exact: true }).click();

    const palette = page.getByRole("dialog", { name: "Search" });
    const search = palette.getByPlaceholder("Search or ask a question…");
    const result = palette
      .locator('[role="option"][data-result-kind="post"]')
      .filter({ hasText: post.title });
    await search.fill(post.title);
    await expect(result).toBeVisible();

    await search.press("Tab");
    await expect(
      palette.getByRole("radio", { name: "Conversations", exact: true }),
    ).toHaveAttribute("aria-checked", "true");
    await search.press("Shift+Tab");
    await expect(palette.getByRole("radio", { name: "Everything", exact: true })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(result).toBeVisible();

    await result.click();
    await expect(page).toHaveURL(post.postUrl);
    await expect(palette).toBeHidden();
    await expect(page.getByTestId("postTitle")).toHaveText(post.title);

    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(search).toHaveValue("");
    await expect(palette.getByRole("radio", { name: "Everything", exact: true })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  } finally {
    await awaitServerMutations(page);
    await circle.deleteCircle();
  }
});

test("Native editing keys select query text without changing the search filter", async ({
  adminPage: page,
}) => {
  await page.goto("/", { waitUntil: "load" });
  await waitForCircleSidebar(page);
  await page.locator("body").press("ControlOrMeta+K");
  const palette = page.getByRole("dialog", { name: "Search" });
  const search = palette.getByPlaceholder("Search or ask a question…");
  const everything = palette.getByRole("radio", { name: "Everything", exact: true });
  const selectedText = () =>
    search.evaluate((input: HTMLInputElement) =>
      input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
    );

  await expect(search).toBeFocused();
  await search.fill("roadmap");
  await search.press("ControlOrMeta+A");
  await search.press("ArrowRight");
  await search.press("Shift+ArrowLeft");
  await expect.poll(selectedText).toBe("p");
  await expect(everything).toHaveAttribute("aria-checked", "true");

  await search.press("ControlOrMeta+A");
  await search.press("ArrowLeft");
  await search.press("Shift+ArrowRight");
  await expect.poll(selectedText).toBe("r");
  await expect(everything).toHaveAttribute("aria-checked", "true");

  await search.press("End");
  await search.press("Shift+Home");
  await expect.poll(selectedText).toBe("roadmap");
  await search.press("Home");
  await search.press("Shift+End");
  await expect.poll(selectedText).toBe("roadmap");
  await expect(everything).toHaveAttribute("aria-checked", "true");

  await search.press("ControlOrMeta+K");
  await expect(palette).toBeHidden();
});
