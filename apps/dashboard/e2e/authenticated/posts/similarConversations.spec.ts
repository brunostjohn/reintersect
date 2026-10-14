import { expect, type Page } from "@playwright/test";
import { createCircle, type TestCircle, test } from "$e2e/fixtures";

interface MockSimilarConversationOptions {
  circleName: string;
  circleSlug: string;
  id: string;
  title: string;
}

const mockSimilarConversation = ({
  circleName,
  circleSlug,
  id,
  title,
}: MockSimilarConversationOptions) => ({
  id,
  author: { id: "author-1", name: "Test Author" },
  betterTitle: title,
  _rankingScore: 1,
  circle: {
    emoji: "💬",
    id: "circle-1",
    name: circleName,
    slug: circleSlug,
  },
  titleWithoutMarkdown: title,
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
});

const fulfillSearch = async (page: Page, hits: Record<string, unknown>[]) => {
  await page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: hits.length,
        hits,
        limit: 3,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );
};

test.describe("Similar conversations in the composer", () => {
  let circle: TestCircle;
  let otherCircle: TestCircle;

  test.beforeAll(async ({ workspaceActors }) => {
    circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    otherCircle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
  });

  test.afterAll(async () => {
    await Promise.all([circle.deleteCircle(), otherCircle.deleteCircle()]);
  });

  test.beforeEach(async ({ adminPage }) => {
    await circle.navigateTo({ page: adminPage });
    await adminPage.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("drafts::")) localStorage.removeItem(key);
      }
    });
  });

  test("searches when the completed title loses focus and clears blank-state results", async ({
    adminPage,
  }) => {
    const hit = mockSimilarConversation({
      circleName: circle.name,
      circleSlug: circle.slug,
      id: "focus-triggered-conversation",
      title: "Focus-triggered result",
    });
    const capturedRequest = {
      resolve: (_body: { federation: { limit: number } }) => {},
    };
    const requestReceived = new Promise<{ federation: { limit: number } }>((resolve) => {
      capturedRequest.resolve = resolve;
    });
    const scopedRequests: { queries: { filter?: string; q: string }[] }[] = [];
    const scopedRequest = Promise.withResolvers<{ queries: { filter?: string; q: string }[] }>();
    await adminPage.route("**/multi-search", async (route) => {
      const request = route.request().postDataJSON() as {
        federation: { limit: number };
        queries: { filter?: string; q: string }[];
      };
      capturedRequest.resolve(request);
      if (request.queries.some(({ filter }) => filter?.includes(otherCircle.id))) {
        scopedRequests.push(request);
        scopedRequest.resolve(request);
      }
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          estimatedTotalHits: 1,
          hits: [hit],
          limit: 3,
          offset: 0,
          processingTimeMs: 1,
        }),
      });
    });

    await adminPage.getByTestId("circleComposerButton").click();
    const title = adminPage.getByTestId("titleEditor").getByRole("textbox");
    await title.fill("Planning focus triggered search");
    await adminPage.getByRole("button", { name: "Select conversation circle" }).click();

    await expect(requestReceived).resolves.toMatchObject({ federation: { limit: 3 } });
    await adminPage.keyboard.press("Escape");
    const result = adminPage.getByRole("link", { name: /Focus-triggered result/ });
    await expect(result).toBeVisible();

    const suggestions = adminPage.getByTestId("similarConversations");
    await expect(suggestions).toBeVisible();

    const content = adminPage.getByTestId("contentEditor").getByRole("textbox");
    await content.fill("with a revised body before changing circles");
    await adminPage.getByRole("button", { name: "Select conversation circle" }).click();
    await adminPage.getByRole("option").filter({ hasText: otherCircle.name }).click();

    const revisedScopedRequest = await scopedRequest.promise;
    expect(revisedScopedRequest.queries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          filter: `teamId = "${otherCircle.id}"`,
          q: expect.stringContaining("revised body"),
        }),
      ]),
    );
    expect(scopedRequests).toHaveLength(1);

    await title.click();
    await title.press("ControlOrMeta+A");
    await title.press("Backspace");
    await expect(title).toHaveText("");
    await content.click();
    await content.press("ControlOrMeta+A");
    await content.press("Backspace");
    await expect(content).toHaveText("");
    await expect(suggestions).toHaveCount(0);
  });

  test("keeps prior results visible when a refresh fails", async ({ adminPage }) => {
    const staleHit = mockSimilarConversation({
      circleName: circle.name,
      circleSlug: circle.slug,
      id: "stale-conversation",
      title: "Quarterly roadmap decisions",
    });
    const failedRequest = {
      release: () => {},
      started: () => {},
    };
    const failedRequestStarted = new Promise<void>((resolveStarted) => {
      failedRequest.started = resolveStarted;
    });
    const releaseFailedRequest = new Promise<void>((resolveRequest) => {
      failedRequest.release = resolveRequest;
    });
    await adminPage.route("**/multi-search", async (route) => {
      const body = route.request().postDataJSON() as { queries: { q: string }[] };
      const query = body.queries[0]?.q ?? "";

      if (query.includes("Hiring engineering leaders")) {
        failedRequest.started();
        await releaseFailedRequest;
        await route.fulfill({ status: 503 });
        return;
      }

      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          estimatedTotalHits: 1,
          hits: [staleHit],
          limit: 3,
          offset: 0,
          processingTimeMs: 1,
        }),
      });
    });

    await adminPage.getByTestId("circleComposerButton").click();
    const title = adminPage.getByTestId("titleEditor").getByRole("textbox");
    await title.fill("Planning quarterly roadmap");

    const staleResult = adminPage.getByRole("link", { name: /Quarterly roadmap decisions/ });
    await expect(staleResult).toBeVisible();

    await title.fill("Hiring engineering leaders");
    await failedRequestStarted;
    await expect(staleResult).toBeVisible();

    failedRequest.release();
    await expect(adminPage.getByText("May be outdated", { exact: true })).toBeVisible();
    await expect(staleResult).toBeVisible();
  });

  test("reopens with loaded results already expanded and stable", async ({ adminPage }) => {
    await fulfillSearch(adminPage, [
      mockSimilarConversation({
        circleName: circle.name,
        circleSlug: circle.slug,
        id: "reopen-conversation",
        title: "Stable composer results",
      }),
    ]);

    await adminPage.getByTestId("circleComposerButton").click();
    const title = adminPage.getByTestId("titleEditor").getByRole("textbox");
    await title.fill("Planning stable results");
    await expect(adminPage.getByRole("link", { name: /Stable composer results/ })).toBeVisible();

    await adminPage.mouse.click(4, 4);
    await expect(adminPage.getByRole("dialog")).toBeHidden();
    await adminPage.getByTestId("circleComposerButton").click();

    const result = adminPage.getByRole("link", { name: /Stable composer results/ });
    await expect(result).toBeVisible();
    await expect(
      adminPage.getByRole("button", { name: "1 similar conversation", exact: true }),
    ).toHaveAttribute("data-state", "open");
    expect(
      await result.evaluate((element) => {
        const content = element.closest<HTMLElement>('[data-state="open"]');
        return content ? getComputedStyle(content).animationName : undefined;
      }),
    ).toBe("none");
  });

  test("keeps long similar conversations within the desktop composer", async ({ adminPage }) => {
    const longTitle =
      "Why was Slack the last company that reached this magnitude of explosive growth while others did not?";
    await fulfillSearch(adminPage, [
      mockSimilarConversation({
        circleName: circle.name,
        circleSlug: circle.slug,
        id: "long-conversation",
        title: longTitle,
      }),
    ]);

    await adminPage.getByTestId("circleComposerButton").click();
    await adminPage.getByTestId("titleEditor").getByRole("textbox").fill("Slack growth comparison");

    const dialog = adminPage.getByRole("dialog");
    const result = adminPage.getByRole("link", { name: /Why was Slack the last company/ });
    await expect(result).toBeVisible();
    await expect(async () => {
      const dialogBox = await dialog.boundingBox();
      const resultBox = await result.boundingBox();
      if (!(dialogBox && resultBox)) throw new Error("Expected visible composer bounds");

      expect(resultBox.x + resultBox.width).toBeLessThanOrEqual(dialogBox.x + dialogBox.width);
    }).toPass();
  });

  test("keeps a long composer body scrollable", async ({ adminPage }) => {
    await adminPage.getByTestId("circleComposerButton").click();
    const contentEditor = adminPage.getByTestId("contentEditor");
    await contentEditor
      .getByRole("textbox")
      .fill(Array.from({ length: 80 }, (_, index) => `Composer line ${index + 1}`).join("\n"));

    const scrollState = await contentEditor.evaluate((element) => {
      const scrollable = Array.from(element.parentElement?.querySelectorAll("*") ?? [])
        .concat(getAncestors(element))
        .find((candidate) => {
          const node = candidate as HTMLElement;
          return (
            /(auto|scroll)/.test(getComputedStyle(node).overflowY) &&
            node.scrollHeight > node.clientHeight
          );
        }) as HTMLElement | undefined;

      if (!scrollable) return undefined;
      scrollable.scrollTop = scrollable.scrollHeight;
      return {
        clientHeight: scrollable.clientHeight,
        scrollHeight: scrollable.scrollHeight,
        scrollTop: scrollable.scrollTop,
      };

      function getAncestors(node: Element): Element[] {
        const { parentElement } = node;
        return parentElement ? [parentElement, ...getAncestors(parentElement)] : [];
      }
    });

    expect(scrollState).toBeDefined();
    expect(scrollState?.scrollHeight).toBeGreaterThan(scrollState?.clientHeight ?? 0);
    expect(scrollState?.scrollTop).toBeGreaterThan(0);
  });
});
