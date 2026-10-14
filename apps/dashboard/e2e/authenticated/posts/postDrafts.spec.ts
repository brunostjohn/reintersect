import { expect, type Page } from "@playwright/test";
import {
  awaitServerMutations,
  createCircle,
  deleteCurrentPost,
  fillEditor,
  isolatedTest,
  openCircleComposer,
  settlePendingServerMutations,
  shortId,
  type TestCircle,
} from "$e2e/fixtures";

interface DraftFixtures {
  circle: TestCircle;
}

const test = isolatedTest.extend<DraftFixtures>({
  circle: async ({ adminPage, workspaceActors }, use) => {
    const circle = await createCircle({
      kind: "posts",
      organizationId: workspaceActors.workspace.id,
      ownerMemberId: workspaceActors.admin.memberId,
    });
    await use(circle);
    await settlePendingServerMutations(adminPage);
    await circle.deleteCircle();
  },
});

const typeDraft = async (page: Page, title: string, body: string) => {
  await fillEditor({ locator: page.getByTestId("titleEditor"), text: title });
  await fillEditor({ locator: page.getByTestId("contentEditor"), text: body });
};

const fulfillSimilarSearch = async (page: Page, circle: TestCircle) => {
  await page.route("**/multi-search", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        estimatedTotalHits: 1,
        hits: [
          {
            id: "saved-draft-similar-result",
            author: { id: "author-1", name: "Test Author" },
            betterTitle: "Related quarterly planning discussion",
            circle: {
              emoji: "💬",
              id: circle.id,
              name: circle.name,
              slug: circle.slug,
            },
            titleWithoutMarkdown: "Related quarterly planning discussion",
            _rankingScore: 1,
            _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
          },
        ],
        limit: 4,
        offset: 0,
        processingTimeMs: 1,
      }),
    }),
  );
};

test.describe("Post drafts", () => {
  test.beforeEach(async ({ adminPage, circle }) => {
    await circle.navigateTo({ page: adminPage });
  });

  test("closing meaningful work offers Cancel, Discard, and Save", async ({ adminPage }) => {
    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("saveDraftButton")).toHaveCount(0);

    await typeDraft(adminPage, "Prompt journey", "This body is meaningful.");
    await expect(adminPage.getByTestId("saveDraftButton")).toBeVisible();

    await adminPage.getByRole("button", { name: "Close composer" }).click();
    const prompt = adminPage.getByTestId("composerClosePrompt");
    await expect(prompt).toBeVisible();

    await prompt.getByRole("button", { name: "Cancel" }).click();
    await expect(prompt).not.toBeVisible();
    await expect(adminPage.getByRole("dialog")).toBeVisible();
    await expect(adminPage.getByTestId("titleEditor")).toContainText("Prompt journey");

    await adminPage.getByRole("button", { name: "Close composer" }).click();
    await expect(adminPage.getByTestId("composerClosePrompt")).toBeVisible();
    await adminPage.getByTestId("discardDraftAction").click();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();

    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).not.toContainText("Prompt journey");
  });

  test("blank and circle-only compositions close without a prompt", async ({ adminPage }) => {
    await openCircleComposer(adminPage);

    await adminPage.keyboard.press("Escape");
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await expect(adminPage.getByTestId("composerClosePrompt")).not.toBeVisible();
  });

  test("clicking outside keeps the composition local without prompting", async ({ adminPage }) => {
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Local close title", "Local close body.");

    await adminPage.mouse.click(4, 4);

    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await expect(adminPage.getByTestId("composerClosePrompt")).not.toBeVisible();
    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).toContainText("Local close title");
    await expect(adminPage.getByTestId("contentEditor")).toContainText("Local close body.");

    await adminPage.keyboard.press("Escape");
    await expect(adminPage.getByTestId("composerClosePrompt")).toBeVisible();
    await adminPage.getByTestId("discardDraftAction").click();
  });

  test("Save draft persists to the server, clears the composer, and keeps the circle", async ({
    adminPage,
    circle,
  }) => {
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Server saved title", "Server saved body.");

    await adminPage.getByTestId("saveDraftButton").click();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await awaitServerMutations(adminPage);

    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).not.toContainText("Server saved title");
    await expect(adminPage.getByTestId("contentEditor")).not.toContainText("Server saved body.");
    await expect(adminPage.getByRole("dialog").getByText(circle.name)).toBeVisible();

    await adminPage.keyboard.press("Escape");
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
  });

  test("saving from the close prompt closes after optimistic acceptance", async ({ adminPage }) => {
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Prompt saved title", "Prompt saved body.");

    await adminPage.getByRole("button", { name: "Close composer" }).click();
    const prompt = adminPage.getByTestId("composerClosePrompt");
    await expect(prompt).toBeVisible();

    await adminPage.getByTestId("saveDraftAction").click();
    await expect(prompt).not.toBeVisible();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await awaitServerMutations(adminPage);

    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).not.toContainText("Prompt saved title");
  });

  test("publishing rotates local work before an immediate reopen", async ({
    adminPage,
    circle,
  }) => {
    const publishedTitle = `Published composition ${shortId()}`;
    const publishedBody = `Published body ${shortId()}`;
    const replacementTitle = `Replacement composition ${shortId()}`;
    const replacementBody = `Replacement body ${shortId()}`;

    await openCircleComposer(adminPage);
    await typeDraft(adminPage, publishedTitle, publishedBody);

    const dialog = adminPage.getByRole("dialog");
    await dialog.getByRole("button", { name: "Post", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(adminPage).toHaveURL(new RegExp(`/circles/${circle.slug}/conversation/.+`));

    const publishedUrl = adminPage.url();
    await adminPage.goBack();
    await expect(adminPage).toHaveURL(`/circles/${circle.slug}`);
    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).toHaveText("");
    await expect(adminPage.getByTestId("contentEditor")).toHaveText("");
    await expect(dialog.getByText(circle.name)).toBeVisible();

    await typeDraft(adminPage, replacementTitle, replacementBody);
    await adminPage.mouse.click(4, 4);
    await expect(dialog).not.toBeVisible();

    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).toContainText(replacementTitle);
    await expect(adminPage.getByTestId("contentEditor")).toContainText(replacementBody);
    await expect(adminPage.getByTestId("titleEditor")).not.toContainText(publishedTitle);
    await expect(adminPage.getByTestId("contentEditor")).not.toContainText(publishedBody);

    await adminPage.getByRole("button", { name: "Close composer" }).click();
    await adminPage.getByTestId("discardDraftAction").click();
    await expect(dialog).not.toBeVisible();

    await awaitServerMutations(adminPage);
    await adminPage.goto(publishedUrl, { waitUntil: "load" });
    await expect(adminPage.getByTestId("postTitle").getByText(publishedTitle)).toBeVisible();
    await expect(adminPage.getByTestId("postContent").getByText(publishedBody)).toBeVisible();

    await awaitServerMutations(adminPage);
    await deleteCurrentPost({ page: adminPage, circle: circle.slug, title: publishedTitle });
    await awaitServerMutations(adminPage);
  });

  test("saved drafts appear on the drafts page, reopen, autosave, and delete", async ({
    adminPage,
    circle,
  }) => {
    await fulfillSimilarSearch(adminPage, circle);
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Quarterly planning notes", "First pass at the roadmap.");
    await expect(
      adminPage.getByRole("link", { name: /Related quarterly planning discussion/ }),
    ).toBeVisible();
    await adminPage.getByTestId("saveDraftButton").click();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await awaitServerMutations(adminPage);

    const draftsNav = adminPage.getByRole("link", { name: "Drafts" });
    await expect(draftsNav).toBeVisible();
    await draftsNav.click();
    await expect(adminPage.getByRole("heading", { name: "Drafts" })).toBeVisible();

    const card = adminPage.getByTestId("draftCard").filter({ hasText: "Quarterly planning notes" });
    await expect(card).toBeVisible();

    await card.click();
    await adminPage.getByRole("dialog").waitFor();
    await expect(adminPage.getByTestId("titleEditor")).toContainText("Quarterly planning notes");
    await expect(adminPage.getByTestId("contentEditor")).toContainText(
      "First pass at the roadmap.",
    );
    await expect(
      adminPage.getByRole("link", { name: /Related quarterly planning discussion/ }),
    ).toBeVisible();

    await fillEditor({
      locator: adminPage.getByTestId("contentEditor"),
      text: " Now with a second pass.",
    });
    await adminPage.getByRole("button", { name: "Close composer" }).click();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await expect(card).toContainText("Now with a second pass.");
    await awaitServerMutations(adminPage);

    await card.hover();
    await card.locator("..").getByTestId("deleteDraftButton").click();
    await expect(adminPage.getByTestId("deleteDraftDialog")).toBeVisible();
    await adminPage.getByTestId("confirmDeleteDraft").click();

    await expect(card).not.toBeVisible();
    await awaitServerMutations(adminPage);
  });

  test("saved draft content stays intact through the close transition", async ({ adminPage }) => {
    const savedTitle = "Saved close transition";
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, savedTitle, "Saved close transition body.");
    await adminPage.getByTestId("saveDraftButton").click();
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();
    await awaitServerMutations(adminPage);

    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Working close transition", "Working close transition body.");
    await adminPage.mouse.click(4, 4);
    await expect(adminPage.getByRole("dialog")).not.toBeVisible();

    await adminPage.getByRole("link", { name: "Drafts" }).click();
    const card = adminPage.getByTestId("draftCard").filter({ hasText: savedTitle });
    await card.click();
    await expect(adminPage.getByTestId("titleEditor")).toContainText(savedTitle);

    await adminPage.addStyleTag({
      content: '[role="dialog"][data-state="closed"] { animation-duration: 2s !important; }',
    });
    await adminPage.getByRole("button", { name: "Close composer" }).click();

    const closingDialog = adminPage.locator('[role="dialog"][data-state="closed"]');
    await closingDialog.waitFor({ state: "attached" });
    expect(await closingDialog.getByTestId("titleEditor").textContent()).toContain(savedTitle);
    expect(await closingDialog.getByTestId("saveDraftButton").count()).toBe(0);
  });

  test("local work survives a reload and restores into the composer", async ({ adminPage }) => {
    await openCircleComposer(adminPage);
    await typeDraft(adminPage, "Reload survivor", "Still here after reload.");

    await expect
      .poll(() =>
        adminPage.evaluate(() =>
          Object.entries(localStorage).some(
            ([key, value]) => key.startsWith("drafts::") && value.includes("Reload survivor"),
          ),
        ),
      )
      .toBe(true);
    await adminPage.reload({ waitUntil: "load" });

    await openCircleComposer(adminPage);
    await expect(adminPage.getByTestId("titleEditor")).toContainText("Reload survivor");
    await expect(adminPage.getByTestId("contentEditor")).toContainText("Still here after reload.");
  });
});
